# AiRep24 for WooCommerce

Version 1.0.4 connects WooCommerce to the hosted AiRep24 service. See https://airep24.com/ for product information. All source ships in this directory. Local confirmed product alerts and engagement statistics have no paid-plan dependency. Product-page alerts work without a hosted service connection.

Published page links, active menus and form structure are included when page sync is allowed. The collector reads the store's anonymous public HTML without cookies or redirects, so server-rendered shortcode forms can be discovered. It falls back to stored content when the public page is unavailable or exceeds the safe response size. Input values, credentials, payment fields and private destinations are excluded. Forms are never submitted; JavaScript-only forms are not executed. Theme colors and local alert health can be checked without a paid service connection. Automatic synchronization can be paused; manual full sync remains available.

Hosted Stripe billing, when separately configured for WooCommerce, redirects only to Stripe Checkout or its Customer Portal. The plugin never receives card details. Promotion codes are entered in Stripe Checkout. Checkout availability depends on the hosted service configuration; installation and connection do not create a paid subscription. Existing website, Shopify and Wix payment integrations are separate.

See `readme.txt` for installation, data processing, background synchronization and hosted service availability. The release archive contains only this plugin. The hosted service runs separately.

The merchant console uses the WordPress REST nonce and `manage_woocommerce`. The bearer token and private installation ID remain server side. Storefront requests use signed sessions, CSRF and origin checks; logged-in order context additionally needs a WordPress REST nonce and explicit consent.

Optional iPhone device pairing uses PKCE and explicit WordPress administrator
approval, not the installation token. Local device records store only token
hashes; pending requests expire in ten minutes and device sessions in thirty
days. Every request rechecks the approving user's store-management capability
and current installation binding. Revocation is available under Mobile devices.
Expired records are pruned by the existing daily local metrics cleanup and on
pairing requests. The mobile allowlist excludes billing and paid tests/voice.
Compatible native-client publication is separate from plugin installation.

The storefront locally bundles the current shared 3D avatar renderer; only
rig JSON/WebP artwork comes from the service. The image fallback remains until
WebGL is ready, including reduced-motion and unsupported-browser cases. Rig
requests do not carry WordPress nonce/session headers to the artwork origin.

Service contract: `/connect`, `/admin`, `/storefront`, `/snapshots`, `/imports` with chunks/commit, `/product-family`, `/order-methods`, signed vendor billing webhooks and private Telegram webhooks under `/v1/woocommerce`. API base URLs are fixed in code. No Core internal key belongs in the plugin or browser.

Full collection and live deltas call the same product-family builder. Every family has canonical/detail identity and content hashes; Core commits it atomically. Full sync starts a Core timestamp lease before source enumeration. Imported source permissions are rechecked at commit.

Optional third-party Woo extensions (such as subscriptions, memberships, bookings, multilingual plugins and custom checkout modules) require separate store-specific validation. Native grouped/external products retain metadata and links; complex checkout interactions require validation before claiming full parity for a particular store.

## Editable Source

Copyright AiRep24. All plugin files are GPL-3.0-or-later; see LICENSE.
This is the complete editable source. There are no minified assets, hidden
modules, generated runtime bundles, third-party JS packages or mandatory build
tools. Earlier source formatting was compact; this package ships expanded
human-readable formatting. Assets run directly in the browser.

- `airep24woo.php` and `includes/*.php`: entry point, REST security, sync,
  local alerts, local metrics and service adapter.
- `assets/admin.js`: merchant console source.
- `assets/airep24-widget.js`: WooCommerce storefront widget source.
- `assets/airep24-widget-i18n.js`: translation data and localization source.
- `assets/airep24-product-options.js`: variation selection source.
- `assets/airep24-cart-recommendations.js`: cart deduplication source.
- `assets/product-alerts.js`: standalone local product-alert form source.
- `assets/*.css`: editable widget and console styles.

## Development And Packaging

Use PHP 7.4+, WordPress 6.8+ and WooCommerce 10+.

```sh
find . -name '*.php' -exec php -l {} \;
for file in assets/*.js; do node --check "$file"; done
```

Run WordPress Plugin Check on the exact release ZIP in a test installation.
Test activation, signed REST sessions, anonymous/admin separation, variations,
cart, opt-in/confirmation/unsubscribe, privacy export and deactivation.
Intercept test mail and block external HTTP; do not call paid AI just to test
local features. Private custom-table queues use fresh SQL reads and atomic
claims rather than stale shared object-cache entries.

No compilation is needed. Rebuild from these sources:

```sh
cd ..
zip -r airep24-for-woocommerce-1.0.4.zip airep24-for-woocommerce \
  -x '*/.git/*' '*/.DS_Store' '*/node_modules/*'
```

The hosted service is separate server software, not part of plugin source.
Its processing, service output and data destinations are documented in
readme.txt. No hosted script replaces local JS/CSS. No public attribution
link is inserted by this plugin. Users can study and modify all distributed
local functionality.
