# 3D Print It admin: how it works

This guide describes the admin as it is in `main` (PRs #3 and #4, plus the instant quoter). It covers what each screen shows, what every control does, who can use it, and what happens on the server. Where a feature depends on something not yet in place, it says so.

---

## 1. Getting in

- Sign in at `/login` with an account listed in the `admin_users` table in Supabase. `/admin/login` redirects there.
- Every `/admin/*` page is wrapped in `AdminRoleRoute`:
  - not signed in → sent to `/login`, and back to the page afterwards;
  - signed in but not an admin → sent to the shop home page;
  - while the role is being checked, the page shows "Checking admin access…".

### Roles

| Role | Can | Can't |
|---|---|---|
| **Viewer** | See orders, catalogue, customers and insights; export CSV | Change anything |
| **Manager** | Everything a viewer can, plus edit the catalogue, colours and categories, and update orders (status, notes, production fields) | Delete orders |
| **Admin** | Everything, including deleting orders | — |

Roles are enforced twice. The UI hides or disables controls you can't use (viewers see a "read-only" notice at the top of editable pages). Separately, **every admin function checks the role on the server** (`requireAdmin(event, { minRole })`): reads need viewer, writes need manager, deleting orders needs admin. Hiding a button is never what protects the data.

---

## 2. The layout

### Desktop (1024 px and wider)

- **Sidebar** on the left (fixed, 240 px):
  - "3D Print It Admin" at the top links to Today.
  - **Jump to… ⌘K** (Ctrl K on Windows) opens the command palette.
  - Navigation: Today, Orders, Quotes (tagged "Not connected"), Catalogue, Customers, Insights, Settings. Catalogue expands to **Products · Colours · Categories** while you're in that section.
  - Account block at the bottom: your email, your role, **View shop** and **Sign out**.
- **Page header**: title, a one-line description, and the page's main buttons on the right (for example Refresh, Export CSV, New product).

### Phone and tablet

- A top bar with a **menu** button (opens the same sidebar as a slide-in sheet), the page title, and a **search** button (opens the palette).
- Tables turn into stacked rows where needed, and on touch screens buttons and inputs grow to at least 44 px.

### Everywhere

- A **Skip to content** link appears on the first Tab press.
- Animations respect the system "reduce motion" setting.
- Messages ("toasts") appear at the corner after saves, with an **Undo** button where an action can be reversed.
- Customer names, addresses and notes use automatic text direction, so Arabic displays correctly.
- The browser tab title follows the page: "Orders · Admin · 3D Print It".

### Command palette (⌘K / Ctrl K)

Type to search. Every word you type has to appear in the result (plain substring matching, so "nami" finds Nami and not every "Mohammed").

| Group | What it lists |
|---|---|
| Go to | Every admin page |
| Actions | **New product (starts as a draft)** for managers and admins; **Export all orders as CSV** for everyone |
| Products | All products, with Published or Draft; opens the product editor |
| Orders | The latest 200 orders by code, customer name and email; opens the order drawer |

The palette only offers safe actions. It never deletes, publishes or changes an order's status.

---

## 3. Today (`/admin`)

The landing page answers "what needs me right now?". The header shows today's date and a **Refresh** button.

**Needs attention** (left column) lists open orders, most urgent first:

1. **Bosta: …** (shown in red): a parcel with a delivery problem, and Bosta's reason.
2. **Overdue since …** (shown in red): has a due date earlier than today.
3. **Due today.**
4. **Waiting for confirmation since …**: still Pending.

Each row shows the order code (opens the drawer), status, the reason, customer, delivery method and total, plus a one-click **next step** button for managers and admins: Confirm → Start printing → Mark shipped → Mark completed. The list shows 6 rows, with **Show all N** below. If due dates aren't set up yet (see Settings), a footnote says overdue orders can't be flagged.

**Orders by status**: six tiles (Pending … Cancelled) with counts. Each tile opens Orders filtered to that status.

**Online revenue** (right column): **Last 7 days** and **{Month} so far**, each with an order count. It counts website product orders placed in the period, excluding cancelled ones. They include Bosta delivery charged at checkout, but not delivery fees confirmed later. Offline sales are in Insights.

**Due next** appears once production fields are set up: the next 5 open orders with a future due date.

**Latest orders**: the 5 most recent orders, with status.

---

## 4. Orders (`/admin/orders`)

### Header

- **Export CSV**: downloads the orders currently shown (after filter and search) as `orders-<filter>-<date>.csv`. The file has a BOM so Excel reads Arabic correctly, and cells starting with `=`, `+`, `-` or `@` are escaped so they can't run as formulas.
- **Refresh.**

### Filter tabs

**All · Open · Overdue · Pending · Confirmed · Processing · Shipped · Completed · Cancelled**, each with a count.

- *Open* means anything not Completed or Cancelled.
- *Overdue* only appears once production fields are set up, and only counts orders that have a due date. Orders without a due date are never called overdue.
- The selected tab is saved in the URL (`?status=pending`), so you can bookmark or share it.

### Search and view

- **Search** matches order code, customer name, email or phone.
- **Table / Board** toggle. Your choice is remembered in this browser.

### Table view

Columns: select box · Order (code and date) · Customer · Items ("2 × Nami +1 more") · Delivery · Due (once set up; "Overdue · 12 Nov" in red) · Total · Status.

- The **Status** dropdown on each row saves immediately. The table updates first, the server confirms, and a toast shows "AB-1234 → Shipped" with **Undo**. If the save fails, the row goes back to how it was and an error toast appears.
- Clicking a row opens the **order drawer**.
- Overdue rows have a red bar on the left edge.
- On phones, each order becomes a stacked card with the status control within thumb reach.

**Bulk actions.** Tick rows, or the header box to tick everything shown, and a bar sticks to the top:

- **N selected**
- **Set status…** (managers and admins): updates them all at once. Any that fail stay selected, and a toast says why.
- **Export selected**: CSV of just those rows.
- **Delete selected…** (admins only): a confirmation, "Delete N orders?", lists the order codes and says they're removed for good, including from customers' accounts, and that Cancelled is the way to stop an order. Up to 200 at a time. Deleted orders leave the list straight away, with a "Deleted N orders" toast.
- **Clear selection.**

### Board view

Six columns, one per status, each with a colour rule and count. Cards show code, customer, items, total, delivery and due date.

- Managers and admins can **drag a card** to another column to change its status (same immediate save and Undo as the table). Each card also has a status dropdown for keyboard and touch users.
- On narrow screens the board scrolls sideways.

### Order drawer (`?order=<id>`)

Slides in from the right. The URL includes the order, so a link opens straight to it.

| Section | Contents |
|---|---|
| **Status** | Status badge, overdue warning, **Change to** dropdown (managers and admins) |
| **Customer** | Name; **email** (opens your mail app), **phone** (dials), **WhatsApp** (opens a chat, shown when the phone has at least 10 digits); the customer's own notes; "Signed-in customer" or "Guest checkout" |
| **Delivery and payment** | Pickup or Bosta with its fee (older orders have no fee), the address and a warning when Bosta doesn't reach all of the area, and the payment method (cash on delivery or InstaPay) |
| **Bosta booking** | Bosta orders only. See "Booking with Bosta" below |
| **Items** | Each line: quantity × name, "Bundle" tag, colour (and accent), each chosen option with its price change, bundle contents, unit price, line subtotal. Then subtotal, delivery and total |
| **Production and notes** | Due date · Print time (hours and minutes) · Material (PLA/PETG) · Filament used (g) · Filament colour · Printer · **Internal notes** (customers never see these). Has **Save** and **Discard** buttons |
| **Status history** | Each status change with its time, recorded by the database. It does **not** record who made the change |
| **Delete order…** | Admins only. Confirmation: "removed for good, including from the customer's account… set it to Cancelled instead" |

**If someone else changed the order while you had it open,** saving is refused rather than overwriting their change. The drawer reloads the latest version and tells you; check it and save again. (Under the hood, every update sends the `updated_at` it was based on, and the server answers `409 CONFLICT` if it no longer matches.)

#### Booking with Bosta

Once an order is Confirmed or Processing, press **Book with Bosta…**:

1. Choose the exact **district**. The list opens on the customer's area; tick **Show all of …** if theirs is in another one.
2. Check the address and mobile number. Changes go to Bosta only, not to the order.
3. Choose the size of the **packed parcel**. Anything bigger than a 50 x 45 cm bag has to be booked in Bosta's dashboard.
4. Tick that the customer **has paid in full**. The site doesn't record the final payment, and the booking tells Bosta to collect nothing.

The tracking number is then saved on the order, with **A4 label** and **A6 label** buttons. Booking doesn't change the order's status. Request the courier's pickup in Bosta's dashboard.

- **An order can only be booked once.** A second press, even from another computer, is refused.
- **"Bosta didn't answer"** means the booking may or may not exist. Press **Check with Bosta** to find out.
- **To cancel a booking,** cancel it in Bosta's dashboard, then open **Need to book it again?** and remove it here. Cancelling the order doesn't cancel the booking.

**Updates from Bosta** arrive by themselves once the webhook is set up:

| Bosta says | What happens |
|---|---|
| Picked up from you (or any later step) | Confirmed or Processing becomes **Shipped** |
| Delivered | The order becomes **Completed** |
| A failed try, returned, lost, damaged, on hold | The status stays. The order shows the reason and goes to the top of **Needs attention** on Today, until it is out for delivery again or you complete, cancel or re-book it |

A cancelled order never changes. Customers see the tracking number, a link to Bosta's page and a short line on **Track your order**, but not Bosta's reason for a problem. Parcels booked in Bosta's dashboard aren't followed.

To set it up, put a long random text in Netlify as `BOSTA_WEBHOOK_SECRET`. In Bosta, under Settings > API Integration > Set Up Your Webhook, enter `https://3dprintit-eg.com/api/bosta-webhook`, the key name `Authorization` and the same text as its value.

Booking needs `supabase/migrations/20270101_order_shipments.sql` run once, and the key in Netlify as `BOSTA_API_KEY` ("Read/Write" access; it doesn't need Full Access).

Until the workspace migration is run, only **Internal notes** shows in the production section, with a notice explaining why.

---

## 5. Quotes (`/admin/quotes`)

This page is deliberately not an inbox, because there's nothing to show yet.

- The website's `/quote` page runs the **3D Print OS instant quoter** (with a WhatsApp fallback if it doesn't load). Quotes and quote orders from it appear in the **3D Print OS console**, not here.
- The old STL upload and quote-email endpoints are switched off on the server (`LEGACY_QUOTE_FLOW_ENABLED`). The admin never turns them on.
- The page shows: an "Not connected" banner with **Open WhatsApp** and **See the quote page**; "What's in place today"; and "What connecting them would take" (a stable 3D Print OS address, a server-to-server API or signed webhook, an admin function holding the secret key, and only then an inbox).

---

## 6. Catalogue (`/admin/catalogue`)

### Header

**Refresh** and **New product** (managers and admins). New product creates a **draft** straight away (hidden from the shop, named "Untitled product", added at the end, and put in the category you're filtering by, if any) and opens it in the editor. A toast confirms: "Draft created: it stays hidden from the shop until you publish it."

If the workspace migration hasn't run, a notice lists what's missing (categories, product options, colour stock flags) and says everything else already works.

### Toolbar

- **Search** by name or slug.
- **Category** filter (All categories, each category, No category), saved in the URL as `?category=`.
- **Status** filter: All, Published, Drafts, Marked out of stock.
- **List / Grid** toggle.

### List view

Columns: select · drag handle · Product (photo, name, catalogue number, slug) · Category ("None" in amber if missing) · Visible (switch) · Price · Sale price · Stock · ⋯ menu.

- **Inline editing.** Click a price, sale price or stock cell, or focus it and press Enter. Enter or clicking away saves; Escape cancels. The **Visible** switch publishes or unpublishes immediately. Every inline save updates the screen first, then confirms with a toast, and goes back if the server refuses.
- **Sale price** must be above 0 and below the regular price. Clearing it ends the sale.
- **Stock** is for your reference only: the shop prints to order and doesn't limit sales by stock. Rows marked out of stock say "Marked out".
- **Reorder** by dragging the handle, or focus it and use the ↑/↓ arrow keys. This is the order the shop shows. Reordering is turned off while a search or filter is active; the handle's tooltip says so.
- **⋯ menu:** Edit (or View for viewers), **Duplicate as draft** (copies details, colours, options, bundle contents and photos into a new hidden draft), **Delete…**.

### Grid view

Shop-style cards with cover photo, name, price and status, plus the same select box, drag and menu.

### Bulk actions

Tick products to show the bulk bar:

- **Publish** / **Move to drafts**
- **Mark out of stock** / **Mark in stock**
- **Set category…** (once categories are set up)
- **Apply colour…**: pick a library colour and a role (Main colour or Accent colour), and it's added to every selected product that doesn't already have it.
- **Delete…**: confirmation "Their photos, colours and options are deleted too. Past orders keep their item names. This can't be undone; move a product to drafts instead if you might want it back."
- **Clear selection.**

### Product editor (`?product=<id>`)

A wide slide-over panel. The header shows the product name, catalogue number and **Published** or **Draft**. Tabs: **Details · Options · Colours · Media**, plus **Bundle** for bundle products. A small amber dot on a tab means it has unsaved changes.

On wide screens a **Shop card preview** beside the tabs shows the product as the shop card will look, updating as you type (name, price, sale, colours, cover photo, draft state).

#### Saving rules

- The **Details** tab is a form with **Save** (shortcut **⌘S / Ctrl+S**) and **Discard** in the footer. The footer says "Unsaved changes to details" when you've edited something, and reminds you "stays a draft until you switch on 'Visible in the shop'".
- **Saving never publishes.** A product only goes live when **Visible in the shop** is switched on, or it's published from the list or bulk bar.
- **Options** and **Bundle** have their own Save buttons. Pressing ⌘S while only those are changed tells you to use that tab's button.
- **Colours** and **Media** save each change as you make it.
- Closing with unsaved changes asks **"Close without saving?"** (Keep editing / Discard and close). Leaving the page also triggers the browser's "leave site?" warning.

#### Details tab

| Field | Notes |
|---|---|
| Name | Required |
| URL slug | Filled in from the name for new products; you can edit it. Hint shows the shop link `/products/<slug>`. Kept unique on the server |
| Category | Or "No category" (once categories are set up) |
| Card line | One short line under the name on shop cards |
| Description | Shown under "About this piece". Blank lines start new paragraphs |
| Price (EGP) | |
| Sale price | Optional; must be above 0 and below the price |
| Weight (grams) | Printed weight |
| Stock count | Reference only (see above) |
| Visible in the shop | The publish switch |
| Marked in stock | |
| This is a bundle | Turns on the Bundle tab ("choose what's inside on the Bundle tab after saving") |

#### Options tab

Choices a customer makes besides colour, such as size, pattern or finish. "No options" means customers only pick colours.

- **Add option group** with a **Group name** (e.g. Size), **Shown as** (Buttons, Swatches, Dropdown or Typed text) and a **Required** switch.
- Each group has values: **Label** · **Swatch** colour (for swatch groups) · **Price ±** (EGP added to or taken off the price) · **Grams ±** · **Available** · **Photos** (how many photos are linked to this value) · move up/down and remove. Use **Add value** to add more.
- **Typed text** has no values: the customer types it, in Arabic or English (a name for a keychain, for example). It appears with the order's other options. The limit is `LIMITS.optionText` in `api/_lib/order-pricing.js`. Needs `supabase/migrations/20261230_text_option_type.sql`.
- Before saving, the tab warns about problems, for example a required group with no available values ("nobody could order it") or a value that would make the price negative.
- **Pre-orders:** products listed in `shared/pre-order.js` get a Pre-order button, and their unavailable values say **Soon**. Make a value available here to start selling it, and set its price change first. Remove the product from that file when it ships normally.
- **Save** writes the whole set in one database transaction, so a half-saved set of options can't happen.
- In the shop, required groups must be chosen before adding to cart. **The price is always recalculated on the server at checkout** from these values, so a tampered cart can't change it. Chosen options appear in the order drawer, emails and receipts.

#### Colours tab

"Changes on this tab save straight away."

- The product's **main** colours and, for two-tone products, **accent** colours, each in an order you can change.
- **Add from the library**: pick from the colour library (archived colours are hidden). Library colours marked **Out of stock** show that tag, and the shop greys them out.
- **One-off colour**: a name, role (Main or Accent) and colour for a shade only this product uses. It's tagged **One-off** and can be promoted later with the **bookmark button** ("save to the library").
- Hex values must look like `#1A2B3C`.

#### Media tab

- **Add photos** (several at once) or drop files onto the box. JPEG, PNG, WebP, AVIF or GIF, up to 8 MB each. Files upload one at a time, with progress ("Uploading 2/5…").
- **The first photo is the cover** on shop cards. Reorder by dragging, or with the ← → buttons; ★ makes a photo the cover.
- **Colour tag** per photo: when a customer picks that colour, the shop switches to its photos. Leave general shots on "Any colour". (Two-tone products show every photo, and the tab says so.)
- **Option tag** per photo (once options are set up): links a photo to an option value in the same way.
- **Delete** asks first ("The file is removed from storage. This can't be undone.").

#### Bundle tab

"What a customer gets in this bundle. The bundle's own price is set on the Details tab." Choose products and quantities, then **Save**. Each product can appear only once; raise its quantity instead.

---

## 7. Colours (`/admin/catalogue/colours`)

"The filament colour library. Products pick their colours from here."

- **Add**: name (e.g. Matte Sand) and a colour picker or hex.
- The table shows: drag handle · **Swatch** (click to change the colour) · **Name** (click to rename) · **Used by** (which products use it, or "Not used") · **Out of stock** switch · **Archived** switch.
- **Renaming or recolouring updates every product that uses the colour**, because products keep their own copy of the name and hex.
- **Out of stock** greys the colour out everywhere in the shop, and checkout refuses it on the server.
- **Archived** hides it from "Add from the library" without removing it from products that already have it. **Show archived** brings archived colours back into the list.
- Drag to set the order colours appear in pickers.

Until the migration runs, adding, renaming, recolouring and reordering work; Out of stock and Archived need the update.

---

## 8. Categories (`/admin/catalogue/categories`)

"How the shop groups products. Shop filters follow this order." This page needs the workspace migration; until then it says categories aren't set up.

- **New category** creates it with a URL slug. Each row shows its shop link `/products?category=<slug>`.
- **Rename** inline (the toast shows the shop link). **Drag** to reorder; the shop's filter chips follow this order.
- **Delete** tells you how many products use it ("N products will lose this category. They stay in the shop under 'All'…") and that old links will show all products. If the product count changed while the dialog was open, the server refuses the delete so you can look again.

In the shop, `/products?category=<slug>` filters by category. Before the migration, the old two categories (from the `brand` column) are used as a fallback.

---

## 9. Customers (`/admin/customers`)

"Everyone who has ordered on the website, grouped by email address." There's no separate customer database: this page is built from orders.

- **Search** by name, email or phone.
- Columns: **Customer** · **Contact** · **Orders** · **Spent** (order totals excluding cancelled orders) · **Last order** · **Account** ("Signed up" if any order came from a signed-in account, otherwise "Guest").
- Expanding a customer lists their orders; each code opens the order drawer.

---

## 10. Insights (`/admin/insights`)

"Calculated from website orders in Supabase. Offline sales are shown separately."

- **Date range:** 7 days · 30 days · 90 days · 12 months · All time.
- **Website sales:** Revenue, Orders, Average order and Items sold for non-cancelled website orders. A comparison with the previous period of the same length is shown only when there's a full previous period of data; otherwise it says there isn't one yet.
- **Orders by status** for the range.
- **Top products** by quantity, with revenue from line totals.
- **Delivery and payment:** pickup vs Bosta, cash on delivery vs InstaPay.
- **Offline sales (entered by hand):** revenue and count from the sales ledger, kept apart from website figures, with a **Manage offline sales** link.
- **Not available yet:** lists metrics that can't honestly be calculated, with the reason. *Filament used* shows only what's recorded on completed orders and never estimates the rest. *Margin per gram*, *Quote conversion*, *Turnaround time* and *Printer utilisation* say what data each would need.

### Sales ledger (`/admin/stats`)

"Offline sales you enter by hand, plus a copy of each website order made automatically when it's completed." Add, edit and delete offline sales (order code, revenue in EGP, weight in grams), and see totals and trends by day, week or month. Linked from Insights and Settings rather than the sidebar.

---

## 11. Settings (`/admin/settings`)

- **Your access:** your role, and a table of what each role can do. Admins are managed in the `admin_users` table in Supabase; there's no screen for that yet.
- **Database setup:** a Ready or Not set up check for each of Categories, Product options, Colour stock and archive, and Order production fields. If any aren't ready, it tells you which file to run in the Supabase SQL editor (safe to run more than once).
- **Switches:**
  - **Order emails:** Ready when `RESEND_API_KEY` and `RESEND_FROM_EMAIL` are set where the server runs. Otherwise orders are saved but no emails go out. (A local `netlify dev` may show Not set up even when Netlify has the keys.)
  - **Server database key:** whether functions have the Supabase service key.
  - **Legacy STL quote flow:** shows on or off. It should stay off, and is set in Netlify, not here.
  - **Catalogue source:** Supabase (the Shopify adapter is kept behind `VITE_CATALOG_SOURCE` and isn't used by the admin).
- **Offline sales:** link to the sales ledger.

---

## 12. One-time setup: the workspace migration

`supabase/migrations/20261118_admin_workspace.sql` adds:

- `product_categories` and `products.category_id`, seeded from the old categories on first run;
- product option groups and values, plus the `admin_save_product_options` function that saves them in one transaction;
- `product_images.option_value_id` for option-linked photos;
- `color_library.out_of_stock` and `is_archived`;
- order production fields: `due_date`, `print_minutes`, `filament_grams`, `filament_material` (PLA/PETG), `production_colour`, `printer_name`;
- row-level security on the new tables: the public reads only what the shop shows, admins read everything, and managers and admins write.

Run it once in the Supabase SQL editor, then reload the admin. Until then, every page works with what exists and shows a notice where a feature is waiting. Admin functions answer `409 SETUP_REQUIRED` instead of failing.

---

## 13. Behind the screens

### Data flow

- **Supabase is the source of truth.** The browser never writes to the database directly for admin work. Every change goes through a Netlify function in `api/` that checks your role and then uses the service-role client.
- Pages load data with React Query (`admin-orders` and `admin-catalog` caches). Edits update the cache first, call the function, then either keep the server's answer or roll back and show an error.

### Admin functions

| Area | Functions |
|---|---|
| Orders | `admin-orders-list`, `admin-orders-get` (with history), `admin-orders-update` (`{orderId, patch, expectedUpdatedAt}` → 409 `CONFLICT` if changed), `admin-orders-bulk-update`, `admin-orders-delete` (admin only: `?id=` for one, a `{ ids }` body for up to 200, `?all=true` for every order) |
| Bosta booking | `admin-order-shipment` (`GET` for viewers; `POST` with `book`, `check`, `clear` or `label` for managers and admins), `bosta-webhook` (called by Bosta, checked by `BOSTA_WEBHOOK_SECRET`) |
| Products | `admin-products-list`, `admin-products-upsert`, `admin-products-patch` (inline edits), `admin-products-bulk`, `admin-products-duplicate`, `admin-products-delete`, `admin-products-reorder` |
| Photos | `admin-product-images-upload`, `-reorder`, `-delete`, `-set-color`, `-set-option` |
| Product colours | `admin-product-colors-upsert` (with "save to library"), `-reorder`, `-delete` |
| Colour library | `admin-color-library-save`, `-reorder`, `-apply` |
| Bundles | `admin-bundle-items-set`, `admin-bundles-upsert`, `admin-bundles-delete` |
| Sales ledger | `admin-stats-list`, `-add`, `-update`, `-delete` |
| Options | `admin-product-options-save` |
| Categories | `admin-categories-save`, `-reorder`, `-delete` |
| Setup | `admin-setup-status` |

Code lives in `src/pages/admin/` (pages), `src/components/admin/` (shell, palette, shared UI, `catalogue/`, `orders/`) and `src/lib/admin/` (API calls, roles, statuses, orders, catalogue, colours, options).

### What the admin does *not* do

- **No audit log.** Status history records when a status changed, not who changed it, and other edits aren't logged.
- **Quotes aren't connected** (see section 5).
- **No admin-user management screen.**
- **Stock doesn't limit sales.**
- **Some delivery fees aren't in totals:** New Valley, North Coast and South Sinai have no set price, and older delivery orders have none either. Confirm those with the customer.
- **Delivery prices are in the code** (`shared/delivery.js`), one price per order. They cover Bosta's small and medium parcels, up to a 40 x 35 cm bag. Bosta's bulky prices start above 50 x 100 cm, and its limit is 20 kg. Customers are told a larger or heavier order can cost more, so contact them with the new price before you ship; the site doesn't change the order's total for you.
