import { createContext, useContext, useState, useCallback, ReactNode } from "react";
import { QuoteResult } from "./quote-calculator";
import type { BrandId, SelectedOption } from "@/lib/brand-catalog";
import { localStore } from "@/lib/storage";

export interface CartItem {
  id: string;
  fileName: string;
  fileBuffer: ArrayBuffer;
  quote: QuoteResult;
  material: string;
  quality: string;
  infill: number;
}

export interface ProductCartItem {
  id: string;
  brand: BrandId;
  productId: string;
  productName?: string;
  productSlug?: string;
  isBundle?: boolean;
  bundleItems?: Array<{ productId: string; name: string; slug?: string; qty: number }>;
  qty: number;
  primaryColorId: string;
  secondaryColorId: string;
  primaryColorName?: string;
  secondaryColorName?: string;
  ledsEnabled: boolean;
  /** Option choices (size, pattern…). The server re-prices them at checkout. */
  options?: SelectedOption[];
  unitPrice: number;
}

interface CartContextType {
  cart: CartItem[];
  addToCart: (item: CartItem) => void;
  removeFromCart: (id: string) => void;
  clearCart: () => void;
  getTotalPrice: () => number;

  productCart: ProductCartItem[];
  addProductToCart: (item: Omit<ProductCartItem, "id">) => void;
  removeProductFromCart: (id: string) => void;
  updateProductQty: (id: string, qty: number) => void;
  clearProductCart: () => void;
  getProductSubtotal: () => number;

  /** Whether the cart panel is showing. */
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export const CartProvider = ({ children }: { children: ReactNode }) => {
  const [cart, setCart] = useState<CartItem[]>(() => {
    const saved = localStore.getItem("3d-print-cart");
    if (!saved) return [];
    try {
      const parsed = JSON.parse(saved) as Array<Omit<CartItem, "fileBuffer">>;
      return parsed.map((item) => ({
        ...item,
        fileBuffer: new ArrayBuffer(0), // Files can't be stored in localStorage
      }));
    } catch {
      return [];
    }
  });

  const [productCart, setProductCart] = useState<ProductCartItem[]>(() => {
    const saved = localStore.getItem("3d-print-product-cart");
    if (!saved) return [];
    try {
      return JSON.parse(saved) as ProductCartItem[];
    } catch {
      return [];
    }
  });

  const [cartOpen, setCartOpen] = useState(false);

  const addToCart = useCallback((item: CartItem) => {
    const newCart = [...cart, item];
    setCart(newCart);
    localStore.setItem("3d-print-cart", JSON.stringify(newCart.map(({ fileBuffer, ...rest }) => rest)));
  }, [cart]);

  const removeFromCart = useCallback((id: string) => {
    const newCart = cart.filter(item => item.id !== id);
    setCart(newCart);
    localStore.setItem("3d-print-cart", JSON.stringify(newCart.map(({ fileBuffer, ...rest }) => rest)));
  }, [cart]);

  const clearCart = useCallback(() => {
    setCart([]);
    localStore.removeItem("3d-print-cart");
  }, []);

  const getTotalPrice = useCallback(() => {
    return cart.reduce((sum, item) => sum + item.quote.totalPrice, 0);
  }, [cart]);

  const addProductToCart = useCallback((item: Omit<ProductCartItem, "id">) => {
    const next: ProductCartItem[] = [
      ...productCart,
      { ...item, id: `${Date.now()}-${Math.random().toString(16).slice(2)}` },
    ];
    setProductCart(next);
    localStore.setItem("3d-print-product-cart", JSON.stringify(next));
  }, [productCart]);

  const removeProductFromCart = useCallback((id: string) => {
    const next = productCart.filter((i) => i.id !== id);
    setProductCart(next);
    localStore.setItem("3d-print-product-cart", JSON.stringify(next));
  }, [productCart]);

  const updateProductQty = useCallback((id: string, qty: number) => {
    const safeQty = Math.max(1, qty || 1);
    const next = productCart.map((i) => (i.id === id ? { ...i, qty: safeQty } : i));
    setProductCart(next);
    localStore.setItem("3d-print-product-cart", JSON.stringify(next));
  }, [productCart]);

  const clearProductCart = useCallback(() => {
    setProductCart([]);
    localStore.removeItem("3d-print-product-cart");
  }, []);

  const getProductSubtotal = useCallback(() => {
    return productCart.reduce((sum, i) => sum + i.unitPrice * Math.max(1, i.qty || 1), 0);
  }, [productCart]);

  return (
    <CartContext.Provider value={{
      cart,
      addToCart,
      removeFromCart,
      clearCart,
      getTotalPrice,
      productCart,
      addProductToCart,
      removeProductFromCart,
      updateProductQty,
      clearProductCart,
      getProductSubtotal,
      cartOpen,
      setCartOpen,
    }}>
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used within CartProvider");
  }
  return context;
};
