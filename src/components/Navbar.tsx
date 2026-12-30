import { useState, useEffect } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useCart } from "@/lib/cart-context";
import { useAuth } from "@/lib/auth-context";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import BrandLogo from "@/components/BrandLogo";

const navLinks = [
  { to: "/products", label: "Shop" },
  { to: "/services", label: "Custom prints" },
  { to: "/gallery", label: "Gallery" },
  { to: "/about", label: "About" },
  { to: "/contact", label: "Contact" },
];

const Navbar = () => {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, isAdmin, signOut, user } = useAuth();
  const { productCart, setCartOpen } = useCart();
  const productCount = productCart.reduce((sum, item) => sum + Math.max(1, item.qty || 1), 0);

  // Close the menu when location changes
  useEffect(() => {
    setMenuOpen(false);
  }, [location]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const navItemClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex min-h-11 items-center text-[15px] transition-colors ${
      isActive ? "text-foreground underline decoration-ink decoration-2 underline-offset-[10px]" : "text-muted-foreground hover:text-foreground"
    }`;

  return (
    <>
      <header className="site-nav fixed inset-x-0 top-0 z-40 border-b border-border bg-background">
        <div className="frame flex h-14 items-center justify-between gap-6">
          <Link to="/" className="inline-flex min-h-11 items-center text-foreground" aria-label="3D Print It, home">
            <BrandLogo size={28} />
          </Link>

          <nav aria-label="Main" className="hidden items-center gap-7 lg:flex">
            {navLinks.map((link) => (
              <NavLink key={link.to} to={link.to} className={navItemClass}>
                {link.label}
              </NavLink>
            ))}
            <NavLink
              to="/quote"
              className={({ isActive }) =>
                `inline-flex min-h-9 items-center border px-3 text-[15px] font-semibold text-foreground transition-colors ${
                  isActive ? "border-ink" : "border-rule hover:border-foreground"
                }`
              }
            >
              Get an instant quote
            </NavLink>
          </nav>

          <div className="flex items-center gap-1 sm:gap-3">
            {isAuthenticated ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="hidden min-h-11 px-2 text-[15px] text-muted-foreground transition-colors hover:text-foreground sm:inline-flex sm:items-center"
                  >
                    Account
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel>
                    <p className="text-xs font-normal text-muted-foreground">Signed in as</p>
                    <p className="truncate" dir="auto">{user?.email || "My account"}</p>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link to={isAdmin ? "/admin" : "/account"} className="cursor-pointer">
                      {isAdmin ? "Admin dashboard" : "Dashboard"}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/orders" className="cursor-pointer">
                      Orders
                    </Link>
                  </DropdownMenuItem>
                  {isAdmin && (
                    <DropdownMenuItem asChild>
                      <Link to="/admin/orders" className="cursor-pointer">
                        Admin orders
                      </Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={async () => {
                      await signOut();
                      navigate("/");
                    }}
                  >
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Link
                to="/login"
                className="hidden min-h-11 items-center px-2 text-[15px] text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
              >
                Log in
              </Link>
            )}

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex min-h-11 items-center px-2 text-[15px] font-semibold text-foreground"
              aria-label={`Cart, ${productCount} ${productCount === 1 ? "item" : "items"}`}
            >
              Cart
              <span
                className={`ml-1.5 inline-flex h-6 min-w-6 items-center justify-center px-1.5 text-[13px] ${
                  productCount > 0 ? "bg-ink text-ink-foreground" : "bg-secondary text-muted-foreground"
                }`}
              >
                {productCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              className="inline-flex min-h-11 items-center pl-2 text-[15px] font-semibold text-foreground lg:hidden"
              aria-expanded={menuOpen}
              aria-controls="site-menu"
            >
              Menu
            </button>
          </div>
        </div>
      </header>

      {/* Phone menu: a full sheet, links set large like a track list */}
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            id="site-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Site menu"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex flex-col bg-background"
          >
            <div className="frame flex h-14 items-center justify-between border-b border-border">
              <BrandLogo size={28} />
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold"
              >
                Close <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <nav aria-label="Main" className="frame ruled flex-1 overflow-y-auto pt-2">
              {[{ to: "/", label: "Home" }, ...navLinks, { to: "/quote", label: "Get an instant quote" }].map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  end={link.to === "/"}
                  className={({ isActive }) =>
                    `flex min-h-[60px] items-center text-[26px] font-bold tracking-[-0.02em] ${
                      isActive ? "text-foreground" : "text-muted-foreground"
                    }`
                  }
                >
                  {link.label}
                </NavLink>
              ))}
            </nav>
            <div className="frame flex gap-6 border-t border-border py-5 text-[15px]">
              {isAuthenticated ? (
                <>
                  <Link to={isAdmin ? "/admin" : "/account"} className="link-quiet">Account</Link>
                  <Link to="/orders" className="link-quiet">Orders</Link>
                </>
              ) : (
                <Link to="/login" className="link-quiet">Log in</Link>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

    </>
  );
};

export default Navbar;
