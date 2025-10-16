const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const cors = require("cors");
const dotenv = require("dotenv");
const Stripe = require("stripe");
const app = express();

const bodyParser = require ("body-parser");
dotenv.config();



const JWT_SECRET = "your_jwt_secret_key"; // keep this secret

// MongoDB
mongoose.connect("mongodb+srv://luryreddy:9701946606a@cluster0.thfigko.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0", {
  useNewUrlParser: true,
  useUnifiedTopology: true
});
// User Schema
const userSchema = new mongoose.Schema({
  username: String,
  password: String,
  cart: [
    {
      productId: String,
      name: String,
      price: Number,
      quantity: { type: Number, default: 1 },
    //   image: String
    }
  ]
});
const User = mongoose.model("User", userSchema);

// Middleware
app.use(express.json());           // parse JSON bodies
app.use(express.urlencoded({ extended: true }));  // parse form bodies
app.use(cors({
  origin: true,        // allow all origins dynamically
  credentials: true    // allow cookies/sessions
}));

// Signup
app.post("/signup", async (req, res) => {
  const { username, password } = req.body;
  const existingUser = await User.findOne({ username });
  if (existingUser) return res.json({ success: false, message: "User already exists" });

  const hashed = await bcrypt.hash(password, 10);
  const user = new User({ username, password: hashed });
  await user.save();

  // create JWT
  const token = jwt.sign({ username }, JWT_SECRET, { expiresIn: "1h" });
  res.json({ success: true, token, username });
});

// Login
app.post("/login", async (req, res) => {
  const { username, password } = req.body;
  const user = await User.findOne({ username });
  if (!user) return res.json({ success: false, message: "User not found" });

  const match = await bcrypt.compare(password, user.password);
  if (!match) return res.json({ success: false, message: "Wrong password" });

  const token = jwt.sign({ username }, JWT_SECRET, { expiresIn: "1h" });
  res.json({ success: true, token, username });
});

//add to cart 
app.post("/add-to-cart", async (req, res) => {
  const { username, product } = req.body; // username and product details from frontend

  try {
    const user = await User.findOne({ username });

    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    // Check if product already in cart
    const existingItem = user.cart.find(item => item.productId === product.productId);

   if (existingItem) {
  existingItem.quantity += product.quantity; // add the selected quantity
} else {
  user.cart.push(product); // include quantity
}

    await user.save();
    res.json({ success: true, message: "Product added to cart", cart: user.cart });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Error adding to cart" });
  }
});

// get cart
app.get("/get-cart/:username", async (req, res) => {
  try {
    const { username } = req.params;
    const user = await User.findOne({ username });

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    res.json({ success: true, cart: user.cart });
    // console.log(user.cart);
  } catch (error) {
    console.error("Error fetching cart:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// ✅ Create Checkout Session

// 🟢 Create Checkout Session
// app.post("/create-checkout-session", async (req, res) => {
//   try {
//     const { lineItems, username } = req.body;

//     if (!username || !lineItems || lineItems.length === 0) {
//       return res.status(400).json({ success: false, message: "Missing username or line items" });
//     }

//     const session = await stripe.checkout.sessions.create({
//       payment_method_types: ["card"],
//       line_items: lineItems,
//       mode: "payment",
//       success_url: "http://localhost:5000/success.html",
//       cancel_url: "http://localhost:5000/cancel.html",
//       metadata: { username }, // ✅ Save username in Stripe session
//     });

//     res.json({ id: session.id });
//   } catch (error) {
//     console.error("Stripe session error:", error);
//     res.status(500).json({ success: false, message: "Stripe session creation failed" });
//   }
// });




// // Stripe requires raw body for webhook verification
// app.post("/webhook", bodyParser.raw({ type: "application/json" }), async (req, res) => {
//   const sig = req.headers["stripe-signature"];
//   const endpointSecret = "your_webhook_secret"; // Replace with your actual webhook secret from Stripe dashboard

//   let event;

//   try {
//     event = stripe.webhooks.constructEvent(req.body, sig, endpointSecret);
//   } catch (err) {
//     console.error("Webhook signature verification failed.", err.message);
//     return res.status(400).send(`Webhook Error: ${err.message}`);
//   }

//   // ✅ When payment is successful
//   if (event.type === "checkout.session.completed") {
//     const session = event.data.object;
//     const username = session.metadata.username;

//     if (username) {
//       try {
//         const user = await User.findOne({ username });
//         if (user) {
//           user.cart = [];
//           await user.save();
//           console.log(`🧹 Cleared cart for user: ${username}`);
//         }
//       } catch (error) {
//         console.error("Error clearing cart:", error);
//       }
//     }
//   }

//   res.json({ received: true });
// });


app.post("/create-checkout-session", async (req, res) => {
  try {
    console.log("Received:", req.body);
    const { username } = req.body;

    if (!username) return res.status(400).json({ error: "Missing username" });

    const user = await User.findOne({ username });
    console.log("Found user:", user);

    if (!user || user.cart.length === 0)
      return res.status(400).json({ error: "Cart empty" });

    const lineItems = user.cart.map((item) => ({
      price_data: {
        currency: "inr",
        product_data: { name: item.name },
        unit_amount: item.price * 100, // Stripe uses paise
      },
      quantity: item.quantity,
    }));

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      line_items: lineItems,
      mode: "payment",
      success_url: "https://stunning-licorice-99bfec.netlify.app//success.html",
      cancel_url: "https://stunning-licorice-99bfec.netlify.app//cancel.html",
    });

    res.json({ url: session.url });
  } catch (err) {
    console.error("Stripe session error:", err);
    res.status(500).json({ error: err.message });
  }
});




// app.post('/create-checkout-session/', async (req, res) => {

//   try {

//     console.log("Received:", req.body);
//     const { username } = req.body;
//     if (!username) return res.status(400).json({ error: 'Missing username' });

    

//     // 🛒 Fetch user and their cart
//     const user = await User.findOne({ username });
//         console.log("Found user:", user);

//     if (!user || !user.cart || user.cart.length === 0) {
//       return res.status(400).json({ error: 'Your cart is empty!' });
//     }
// console.log(user,"dfghj");
//     // 🧾 Create line items dynamically
//     const lineItems = user.cart.map(item => ({
//       price_data: {
//         currency: 'inr',
//         product_data: { name: item.name },
//         unit_amount: item.price * 100, // convert ₹ to paise
//       },
//       quantity: item.quantity,
//     }));
// console.log(lineItems,"dfghjj");
//     // 💳 Create Stripe Checkout Session
//     const session = await stripe.checkout.sessions.create({
//       payment_method_types: ['card'], // only one valid method type
//       line_items: lineItems,
//       mode: 'payment',
//       success_url: 'http://localhost:5500/success.html',
//       cancel_url: 'http://localhost:5500/cancel.html',
//     });

//     res.json({ url: session.url });
//   } catch (error) {
//     console.error('Stripe Checkout Error:', error);
//     res.status(500).json({ error: error.message });
//   }
// });


// app.post('/create-checkout-session', async (req, res) => {
//     console.log("four");
//   try {
//     const userId = req.body.userId; // 👈 Frontend sends user ID
//     if (!userId) return res.status(400).json({ error: 'Missing userId' });

//     // 🛒 Get cart items from DB
//     const cart = await cart.findOne({ userId });
//     if (!cart || cart.items.length === 0) {
//       return res.status(400).json({ error: 'Cart is empty' });
//     }
//     console.log("one");
//     // 🧾 Create Stripe session dynamically
//     const session = await stripe.checkout.sessions.create({
//       payment_method_types: ['card'],
//       line_items: cart.items.map(item => ({
//         price_data: {
//           currency: 'inr',
//           product_data: { name: item.name, images: [item.image] },
//           unit_amount: item.price * 100, // price in paisa
//         },
//         quantity: item.quantity,
//       })),
//       mode: 'payment',
//       success_url: 'http://localhost:5500/success.html',
//       cancel_url: 'http://localhost:5500/cancel.html',
//     });
//     console.log("two");
//     res.json({ url: session.url });
//   } catch (err) {
//     console.log("three");
//     console.error('Stripe Checkout Error:', err.message);
//     res.status(500).json({ error: err.message });
//   }
// });


// clear cart
// ✅ Clear Cart
app.post("/remove-from-cart", async (req, res) => {
  try {
    const { username } = req.body;

    if (!username) {
      return res.status(400).json({ success: false, message: "Username required" });
    }

    // Find the user and empty their cart
    const user = await User.findOne({ username });
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    user.cart = []; // clear all items
    await user.save();

    res.json({ success: true, message: "Cart cleared successfully" });
  } catch (error) {
    console.error("Error clearing cart:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});



// Middleware to verify JWT
function verifyToken(req, res, next) {
  const token = req.headers["authorization"]?.split(" ")[1];
  if (!token) return res.json({ username: null });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.json({ username: null });
  }
}

// Session check
app.get("/session", verifyToken, (req, res) => {
  res.json({ username: req.user?.username || null });
});

// Protected logout route (optional for JWT)
app.post("/logout", (req, res) => {
  // JWT is stateless: frontend just deletes it
  res.json({ success: true });
});

app.listen(5000, () => console.log("Backend running on http://localhost:5000"));
