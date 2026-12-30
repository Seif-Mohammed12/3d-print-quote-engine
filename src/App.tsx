import { Suspense, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CartProvider } from "@/lib/cart-context";
import { AuthProvider } from "@/lib/auth-context";
import ProtectedRoute from "@/components/ProtectedRoute";
import AdminRoleRoute from "@/components/AdminRoleRoute";
import ScrollToTop from "@/components/ScrollToTop";
import CookieConsentBanner from "@/components/CookieConsentBanner";
import ErrorBoundary from "@/components/ErrorBoundary";
import RouteFallback from "@/components/RouteFallback";
import PageProgress from "@/components/PageProgress";
import { lazyPage, ProductDetailPage } from "@/lib/lazy-page";
import CartPanel from "@/components/cart/CartPanel";
import ChatGate from "@/components/chat/ChatGate";
const Index = lazyPage(() => import("./pages/Index"));
const Services = lazyPage(() => import("./pages/Services"));
const Products = lazyPage(() => import("./pages/Products"));
const Gallery = lazyPage(() => import("./pages/Gallery"));
const About = lazyPage(() => import("./pages/About"));
const Contact = lazyPage(() => import("./pages/Contact"));
const TrackOrder = lazyPage(() => import("./pages/TrackOrder"));
const PrivacyPolicy = lazyPage(() => import("./pages/PrivacyPolicy"));
const TermsOfService = lazyPage(() => import("./pages/TermsOfService"));
const RefundPolicy = lazyPage(() => import("./pages/RefundPolicy"));
const Quote = lazyPage(() => import("./pages/Quote"));
const QuoteRequest = lazyPage(() => import("./pages/QuoteRequest"));
const QuoteConfirmation = lazyPage(() => import("./pages/QuoteConfirmation"));
const Cart = lazyPage(() => import("./pages/Cart"));
const Checkout = lazyPage(() => import("./pages/Checkout"));
const OrderConfirmation = lazyPage(() => import("./pages/OrderConfirmation"));
const ProductCheckout = lazyPage(() => import("./pages/ProductCheckout"));
const ProductOrderConfirmation = lazyPage(() => import("./pages/ProductOrderConfirmation"));
const ProductCart = lazyPage(() => import("./pages/ProductCart"));
const Login = lazyPage(() => import("./pages/Login"));
const Signup = lazyPage(() => import("./pages/Signup"));
const AuthCallback = lazyPage(() => import("./pages/AuthCallback"));
const ResetPassword = lazyPage(() => import("./pages/ResetPassword"));
const Account = lazyPage(() => import("./pages/Account"));
const Orders = lazyPage(() => import("./pages/Orders"));
const OrderDetail = lazyPage(() => import("./pages/OrderDetail"));
const AdminToday = lazyPage(() => import("./pages/admin/AdminToday"));
const AdminOrders = lazyPage(() => import("./pages/admin/AdminOrders"));
const AdminQuotes = lazyPage(() => import("./pages/admin/AdminQuotes"));
const AdminCatalogue = lazyPage(() => import("./pages/admin/AdminCatalogue"));
const AdminColours = lazyPage(() => import("./pages/admin/AdminColours"));
const AdminCategories = lazyPage(() => import("./pages/admin/AdminCategories"));
const AdminCustomers = lazyPage(() => import("./pages/admin/AdminCustomers"));
const AdminInsights = lazyPage(() => import("./pages/admin/AdminInsights"));
const AdminSettings = lazyPage(() => import("./pages/admin/AdminSettings"));
const AdminStats = lazyPage(() => import("./pages/admin/AdminStats"));
const NotFound = lazyPage(() => import("./pages/NotFound"));

const queryClient = new QueryClient();

function LegacyProductRedirect() {
  const { productId = "" } = useParams();
  return <Navigate to={`/products/${productId}`} replace />;
}

/** A page that fails to load or crashes shows a message instead of a blank site. */
function PageBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <CartProvider>
        <TooltipProvider>
          <Sonner />
          {/* Navigations run as transitions so the current page stays on screen
              while the next one downloads (PageProgress); RouteFallback only shows on first load. */}
          <BrowserRouter future={{ v7_startTransition: true }}>
            <ScrollToTop />
            <PageProgress />
            <CookieConsentBanner />
            <PageBoundary>
            <Suspense fallback={<RouteFallback />}>
            <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/services" element={<Services />} />
            <Route path="/products" element={<Products />} />
            <Route path="/products/:productId" element={<ProductDetailPage />} />
            <Route path="/pforge" element={<Navigate to="/products" replace />} />
            <Route path="/pforge/:productId" element={<LegacyProductRedirect />} />
            <Route path="/printique" element={<Navigate to="/products" replace />} />
            <Route path="/printique/:productId" element={<LegacyProductRedirect />} />
            <Route path="/gallery" element={<Gallery />} />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/track-order" element={<TrackOrder />} />
            <Route path="/privacy-policy" element={<PrivacyPolicy />} />
            <Route path="/terms-of-service" element={<TermsOfService />} />
            <Route path="/refund-policy" element={<RefundPolicy />} />
            <Route path="/quote" element={<Quote />} />
            <Route path="/quote-request" element={<QuoteRequest />} />
            <Route path="/quote-confirmation" element={<QuoteConfirmation />} />
            <Route path="/cart" element={<Cart />} />
            <Route path="/checkout" element={<Checkout />} />
            <Route path="/order-confirmation" element={<OrderConfirmation />} />
            <Route path="/product-checkout" element={<ProductCheckout />} />
            <Route path="/product-cart" element={<ProductCart />} />
            <Route
              path="/product-order-confirmation"
              element={<ProductOrderConfirmation />}
            />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route
              path="/account"
              element={
                <ProtectedRoute>
                  <Account />
                </ProtectedRoute>
              }
            />
            <Route
              path="/orders"
              element={
                <ProtectedRoute>
                  <Orders />
                </ProtectedRoute>
              }
            />
            <Route
              path="/orders/:orderId"
              element={
                <ProtectedRoute>
                  <OrderDetail />
                </ProtectedRoute>
              }
            />
            <Route path="/admin/login" element={<Navigate to="/login" replace />} />
            <Route
              path="/admin"
              element={
                <AdminRoleRoute>
                  <AdminToday />
                </AdminRoleRoute>
              }
            />
            <Route
              path="/admin/orders"
              element={
                <AdminRoleRoute>
                  <AdminOrders />
                </AdminRoleRoute>
              }
            />
            <Route
              path="/admin/quotes"
              element={
                <AdminRoleRoute>
                  <AdminQuotes />
                </AdminRoleRoute>
              }
            />
            <Route
              path="/admin/catalogue"
              element={
                <AdminRoleRoute>
                  <AdminCatalogue />
                </AdminRoleRoute>
              }
            />
            <Route
              path="/admin/catalogue/colours"
              element={
                <AdminRoleRoute>
                  <AdminColours />
                </AdminRoleRoute>
              }
            />
            <Route
              path="/admin/catalogue/categories"
              element={
                <AdminRoleRoute>
                  <AdminCategories />
                </AdminRoleRoute>
              }
            />
            <Route
              path="/admin/customers"
              element={
                <AdminRoleRoute>
                  <AdminCustomers />
                </AdminRoleRoute>
              }
            />
            <Route
              path="/admin/insights"
              element={
                <AdminRoleRoute>
                  <AdminInsights />
                </AdminRoleRoute>
              }
            />
            <Route
              path="/admin/settings"
              element={
                <AdminRoleRoute>
                  <AdminSettings />
                </AdminRoleRoute>
              }
            />
            <Route
              path="/admin/stats"
              element={
                <AdminRoleRoute>
                  <AdminStats />
                </AdminRoleRoute>
              }
            />
            <Route path="*" element={<NotFound />} />
            </Routes>
            </Suspense>
            </PageBoundary>
            <CartPanel />
            <ErrorBoundary fallback={null}>
              <ChatGate />
            </ErrorBoundary>
          </BrowserRouter>
        </TooltipProvider>
      </CartProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
