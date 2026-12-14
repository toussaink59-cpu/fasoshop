// Panier simple stocké dans localStorage (côté client uniquement).
// Format : [{ productId, name, price, shopId, shopName, offersDelivery, offersPickup, deliveryFee, image, quantity }]

const CART_KEY = "fasoshop_cart";

export function getCart() {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(CART_KEY)) || [];
  } catch {
    return [];
  }
}

export function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  window.dispatchEvent(new Event("fasoshop-cart-updated"));
}

export function addToCart(product) {
  const cart = getCart();
  const existing = cart.find((i) => i.productId === product.id);
  const image = (product.images && product.images[0]) || product.image || null;
  const stockValue = Number(product.stock_quantity);
  const stockQuantity = Number.isInteger(stockValue) && stockValue >= 0 ? stockValue : null;

  if (existing) {
    if (stockQuantity !== null) existing.stockQuantity = stockQuantity;
    existing.stockCheckFailed = false;
    if (!existing.image) existing.image = image;

    if (stockQuantity !== null && existing.quantity >= stockQuantity) {
      saveCart(cart);
      return { added: false, reason: "stock_limit", stockQuantity };
    }
    existing.quantity += 1;
  } else {
    if (stockQuantity === 0) {
      return { added: false, reason: "out_of_stock", stockQuantity };
    }
    cart.push({
      productId: product.id,
      name: product.name,
      price: Number(product.price),
      shopId: product.shop_id,
      shopName: product.shop_name || "Boutique partenaire",
      offersDelivery: product.offers_delivery ?? true,
      offersPickup: product.offers_pickup ?? true,
      deliveryFee: product.delivery_fee ?? 1500,
      image,
      quantity: 1,
      ...(stockQuantity !== null ? { stockQuantity } : {}),
      stockCheckFailed: false,
    });
  }

  saveCart(cart);
  return { added: true, stockQuantity };
}

export function updateQuantity(productId, quantity) {
  let cart = getCart();
  if (quantity <= 0) {
    cart = cart.filter((i) => i.productId !== productId);
  } else {
    cart = cart.map((i) => (i.productId === productId ? { ...i, quantity } : i));
  }
  saveCart(cart);
}

export function removeFromCart(productId) {
  let cart = getCart();
  cart = cart.filter((i) => i.productId !== productId);
  saveCart(cart);
}

export function clearCart() {
  saveCart([]);
}

export function cartCount(cart) {
  return cart.reduce((sum, i) => sum + i.quantity, 0);
}

export function cartTotal(cart) {
  return cart.reduce((sum, i) => sum + i.quantity * i.price, 0);
}