=== AiRep24 for WooCommerce ===
Contributors: airep24
Tags: woocommerce, ai assistant, chat, support, voice
Requires at least: 6.8
Tested up to: 7.1
Requires PHP: 7.4
Stable tag: 1.0.4
License: GPL-3.0-or-later
License URI: https://www.gnu.org/licenses/gpl-3.0.html

Connect your WooCommerce store to the shared AiRep24 sales and support assistant.

== Description ==

Official AiRep24 connector, maintained by AiRep24. It does not claim affiliation with WooCommerce or Automattic.

AiRep24 uses the same hosted assistant engine and storefront interface as its Shopify integration. Manage knowledge, conversations, customer memory, product recommendations, characters, appearance, voice and operator settings from WordPress.

= Store knowledge =

Published products and every variation, stock, prices, descriptions, public specifications, images, categories, tags and brands are collected with public pages, posts, policies and selected store settings. Long documents are split into linked records without silently removing their tail. Large collections are read in background batches. Full snapshots replace knowledge only after all batches arrive; newer product updates and deletions survive an older snapshot.

Shipping zones, methods, public payment labels, tax settings and eligible public promotions can be included. Protected/draft content, secret metadata and email-restricted promotions are excluded. Public product metadata should never contain secrets.

Historical orders are scanned through WooCommerce CRUD, including HPOS, to collect observed payment/shipping method names. Individual customer orders are not added to shared knowledge. After explicit consent, an authenticated customer may share their latest ten order references with the assistant. No billing/shipping addresses or email addresses are included in those references.

= External services and consent =

No store data is transmitted to AiRep24 until an administrator explicitly connects and consents. The fixed service endpoint is https://web.airep24.com/v1/woocommerce. Selected public knowledge is sent when connected sources are synchronized. Storefront conversations and explicitly consented memory/order context are sent when the visitor uses those features. The external service indexes knowledge, performs AI inference, stores hosted conversation/memory data, generates recommendations and supplies selected character/voice resources. This processing is not performed by a local license-unlock mechanism. An AiRep24 service connection and eligible allowance are required for hosted AI processing. See the [AiRep24 Terms of Service](https://airep24.com/policy/terms/), [privacy policy](https://airep24.com/privacy/), and [service website](https://airep24.com/).

Connection credentials stay on the WordPress server. Browsers use same-origin WordPress REST routes and signed sessions. Customer memory is consent based and supports Forget me. Product alerts use confirmation emails, encrypted local addresses, unsubscribe links and WordPress privacy exporters/erasers. Emails are sent through the site's configured WordPress mail service, not through AiRep24. Telegram operator mode is optional and uses https://api.telegram.org through the hosted service; only explicitly connected operators receive notifications. Selected animated characters and generated voice/audio are service output delivered from web.airep24.com or app.airep24.com. Executable JavaScript and CSS are bundled locally. Product images are supplied by the connected store. There are no third-party placeholder-image requests or mandatory public attribution links.

The plugin is free to install. An AiRep24 service connection is required for hosted AI features. Connecting a new eligible store starts a 14-day hosted Growth trial with 100 AI replies. Checkout availability is shown in the connected service's billing screen. The connector supports separately configured WooCommerce Marketplace or Stripe-hosted subscriptions. When enabled, Stripe checkout opens checkout.stripe.com or billing.stripe.com; payment details are entered directly with Stripe, not collected by this plugin. Promotion codes can be entered in Stripe Checkout. See [Stripe terms](https://stripe.com/legal/ssa) and [Stripe privacy](https://stripe.com/privacy). No payment details are required to connect, and no paid subscription starts automatically.

= Free local features =

Product price-drop and restock alerts are fully local and free, with no license, active service connection, trial or paid-plan requirement. The product page includes an alert form even when the hosted assistant is disconnected or its allowance expires. Visitors must opt in and confirm their email before a single notification is sent. Public-product validation, abuse protection and retention rules protect privacy, not paid upgrades. WordPress Cron and mail must be configured.

Local product engagement recording/reporting has no paid-plan or service-connection gate. Administrators can open Product engagement and Local alerts without connecting to AiRep24. The authenticated plugin REST analytics operation supports up to the retained 365 days. Local alert checks run every fifteen minutes when site cron is operational; mail transport acceptance is not proof of recipient delivery. Normal catalog changes are queued consistently; automatic sync can be paused and periodic safety synchronization is daily for every connected plan. Hosted AI quotas do not unlock local PHP or JavaScript functionality.

= Optional mobile operator access =

A compatible AiRep24 iPhone client can request a device connection. A WordPress administrator with manage_woocommerce must explicitly approve it under AiRep24 > Mobile devices. The device can access conversations, assistant settings, knowledge and sync through this store's WordPress API; it does not receive WordPress passwords or the AiRep24 installation key and cannot start billing or paid assistant tests through the mobile route. Device credentials are hashed in a dedicated local table, expire after thirty days, and can be revoked in WordPress. Existing devices lose access immediately if their approving user loses store-management permission or the store connection changes. Pending requests expire after ten minutes. No mobile access is granted by installing the plugin. Mobile client publication and device acceptance are separate from WordPress plugin availability.

= Source code =

All plugin source code is included in this ZIP under GPL-3.0-or-later. PHP files in includes/ and airep24woo.php, JavaScript files in assets/, and CSS files in assets/ are the human-readable editable source, not minified or compiled bundles. No npm, webpack, transpiler or external source repository is required to regenerate installed code: WordPress executes these files directly. Modify the source files and package the plugin directory as a ZIP. See README.md for the inventory and developer checks. No third-party JavaScript library is bundled; WordPress and WooCommerce provide their own runtime APIs.

== Installation ==

1. Back up your store and test on staging first.
2. Install and activate WooCommerce, then install and activate AiRep24 for WooCommerce. Local product alerts work without connecting to AiRep24.
3. Open WooCommerce > AiRep24 and read the data/service consent before connecting.
4. Choose knowledge sources and run Sync. WordPress Cron or Action Scheduler must run.
5. Inspect knowledge and test the assistant before enabling it for customers.

Deactivation stops background jobs and retains settings/history. Reinstallation preserves a private installation identifier in WordPress options. Removing the plugin does not automatically erase hosted account data; use the AiRep24 account/data controls before removal.

== Changelog ==

= 1.0.4 =
* Public navigation and form structure sync without form submission or field values.
* Theme palette, mobile/consent previews, storefront script check and sync controls.
* Compact product cards and complete grouped follow-up questions.
* Local alert health and fifteen-minute checks; standalone features remain free.
* Structured knowledge editing and answer-source diagnostics (requires current hosted Woo service).
* Support for separately configured Stripe checkout; no payment starts on installation.
* WordPress-approved, revocable mobile device access; installation credentials stay on the server.
* Bundled 3D avatar rendering with image fallback and voice-only mouth animation.

= 1.0.3 =
Make local product alerts and statistics independent of service-plan entitlements. Add a standalone product-alert form that works without a hosted connection. Include readable editable source and development instructions. Remove the remote placeholder dependency. Preserve consent, signed sessions, origin checks and private order isolation.

= 1.0.2 =
Refresh native WooCommerce mini-cart and Cart Blocks after widget add-to-cart. Preserve parent product titles for cart-aware recommendations.

= 1.0.1 =
Move the merchant console under WooCommerce to comply with Marketplace navigation requirements.

= 1.0.0 =
Shared Core integration; staged complete knowledge snapshots; product/stock deltas; HPOS context; native console; Shopify storefront assets; characters/persona settings; consent memory; confirmed product alerts; recommendation jobs; Telegram operator integration; voice and billing entitlement checks.
