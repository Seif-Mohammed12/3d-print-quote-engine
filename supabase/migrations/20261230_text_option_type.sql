-- Typed-text product options, e.g. the name on a personalised keychain. Run once in the
-- Supabase SQL Editor after 20261118_admin_workspace.sql. Safe to re-run.
--
-- No new columns: a "text" option group is a product_option_groups row without values, and the
-- customer's text is saved with the order in order_items.item_data, like any other option.

alter table public.product_option_groups drop constraint if exists product_option_groups_display_type_check;
alter table public.product_option_groups
  add constraint product_option_groups_display_type_check
  check (display_type in ('buttons', 'swatches', 'dropdown', 'text'));
