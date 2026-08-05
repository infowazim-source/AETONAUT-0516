# Aeronaut Invoice Generator — Design System

## Brand
Aeronaut Travels (Pvt) Ltd — "Your International Travel Partner"
Address: 759/1/1 Kanthi Mawatha, Hunupitiya, Wattala
Phone: +94 114 27 37 27 | Email: aeronauttravels@gmail.com | Web: www.aeronautravels.lk

## Two Visual Layers
1. **App Shell (builder/dashboard UI)** — modern, clean SaaS/ERP look.
2. **Invoice Document (preview/print/PDF)** — must be a pixel-accurate replica of the reference Aeronaut invoice PDF. This is a formal financial document — clean black/white/grey corporate print layout, NOT futuristic/glass styling.

## App Shell Design
- **Font:** Inter (UI), all numeric columns tabular-nums.
- **Theme:** Light only. Base white `#FFFFFF` / `#F7F8FA` surfaces.
- **Accent:** Electric blue `#2563EB` primary, violet `#7C3AED` secondary for highlights/badges.
- **Cards:** white bg, 1px `#E5E7EB` border, rounded-xl (12-16px), no heavy shadows — flat with soft `shadow-sm` only on hover/interactive elements.
- **Status colors:** Paid `#16A34A` green, Partial `#D97706` amber, Overdue `#DC2626` red, Draft `#6B7280` grey.
- **Sidebar:** left, white, icon + label nav — Dashboard, Invoices, Purchase Orders, Customers, Bank Accounts.
- **Buttons:** primary solid blue `rounded-lg`, secondary outline grey, destructive red text/outline.
- **Tables:** striped-free, border-b rows, sticky header, right-aligned numeric columns.

## Invoice Document Design (exact reference match)
- **Page:** A4 portrait, 210mm x 297mm, 12mm margins, white background, black text, serif-free sans (Helvetica/Inter substitute), small font sizes (8-10pt body, 9pt table).
- **Header:** Left — "AERONAUT TRAVELS" wordmark (letter-spaced caps) + tagline "YOUR INTERNATIONAL TRAVEL PARTNER" below in grey. Right — large light-grey "INVOICE." title.
- **Info bar:** grey `#F3F4F6` strip with 5 columns — INVOICE NO. / ISSUE DATE / DUE DATE / PO NUMBER / PNR — labels 7pt uppercase grey, values 9pt bold black.
- **Bill To row:** left customer name block; right "BALANCE DUE" label + large bold amount in blue-black.
- **Items table:** columns ITEM DESCRIPTION | PASSENGER/NAME | SECTOR/DETAILS | TOTAL (LKR), header row dark navy/black bg with white uppercase text, body rows separated by thin grey lines, secondary description line in grey italic-ish smaller text under each item.
- **Subtotal row:** bold, right-aligned, top border.
- **Footer split (2 columns):** Left — Payment Details note (card surcharge notice) + Bank Account panels (2 side-by-side boxes: bank name, account no., branch, SWIFT). Right — Totals summary panel (Ticket Subtotal, Other Services, Invoice Total, Payments Received (negative, red), Balance Due bold bordered top).
- **Payments Received list:** simple rows — METHOD / AMOUNT / DATE.
- **Signature block:** right-aligned "Authorised Signatory" / "Aeronaut Travels (Pvt) Ltd" with line above.
- **Footer bar:** centered "THANK YOU FOR YOUR BUSINESS", then 4-column strip: ADDRESS / PHONE / EMAIL / WEB.
- **Multi-page:** items table repeats header on page breaks; totals/footer always on last page.

## Typography Scale (App Shell)
- Display/H1: 28px/700
- H2: 20px/600
- Body: 14px/400-500
- Small/labels: 12px/500 uppercase tracking-wide

## Currency & Dates
- Currency: LKR only, formatted `LKR 96,000.00`
- Dates in app: ISO input, displayed as `23MAY26` style (DDMMMYY uppercase) on invoice document to match reference; app shell tables use `YYYY-MM-DD`.
