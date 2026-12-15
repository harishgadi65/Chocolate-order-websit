# Melt & Mail: Website + Admin Portal

## Start the website
You need Node.js (version 18 or newer). No packages to install.

```
node server.js
```

- Website: http://localhost:8000
- Admin portal: http://localhost:8000/admin/

The first time the server starts, it prints the **admin username and password** in the terminal. Write them down. Only a scrambled (hashed) copy is stored.

**Forgot the password?** Stop the server, then run:
```
node server.js --reset-password
```
This prints a new password. Start the server again afterwards.

## What the admin can do
| Tab | What you can change |
|---|---|
| Dashboard | Products live, new orders, total orders, revenue, latest orders |
| Products | Add a new product launch, edit name/size/price/MRP/category/badge/description/photo, show on Home page, hide or delete, change display order (▲ ▼). A live preview shows exactly how the card will look |
| Orders | Every order from the website with customer and address details. Set the status: New → Packed → Shipped → Delivered (or Cancelled) |
| Site settings | Scrolling announcement bar, free-delivery amount, delivery charge, contact email/phone/Instagram |
| Account | Change admin username and password |

Changes go live on the website straight away.

## Where things are saved
- `data/products.json`, `data/orders.json`, `data/settings.json`: your shop data. **Back up the `data` folder regularly.**
- `data/admin.json`: admin login (password is hashed). Never share this file.
- `assets/uploads/`: product photos uploaded in the admin.

The server never serves the `data` folder or `server.js` to visitors.

## Pages
`index.html` (Home), `shop.html`, `how-it-works.html` (QR stamp guide), `story.html`, `checkout.html`, `admin/`.

## Before going live
- Host it on a server that can run Node.js (for example Render, Railway, a VPS, or Hostinger Node hosting), and use **HTTPS** so the admin login is encrypted.
- Connect a payment gateway (for example Razorpay). Checkout currently records the order with the chosen payment method but does not take payment.
- Change the admin password from the Account tab after first login.
