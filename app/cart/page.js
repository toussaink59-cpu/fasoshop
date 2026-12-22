import { getCurrentUser } from "@/lib/session";
import { getCategoriesTree } from "@/lib/queries/categories";
import { getNewArrivals } from "@/lib/queries/homepage";
import CartClient from "@/app/cart/CartClient";

export const metadata = {
  title: "Mon panier",
};

export default async function CartPage() {
  const [user, categories, suggestions] = await Promise.all([getCurrentUser(), getCategoriesTree(), getNewArrivals(6)]);
  return <CartClient initialUser={user} categories={categories} suggestions={suggestions} />;
}
