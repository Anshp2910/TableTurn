# Week 2 – Core Ordering and Menu Build

**Project:** TableTurn Release 1.0  
**Contributor:** Kapa Nandini  
**Period:** 28 December 2026 – 3 January 2027

## 1. Overview

Implemented the core Order Management functionality for TableTurn, enabling orders to be created, retrieved, and updated through backend APIs.

## 2. Features Implemented

### Order Creation
- Implemented `POST /orders` to create new orders.
- Supported four order sources:
  - Counter
  - Captain
  - Table QR
  - Order Desk
- Added validation for order items and quantities.

### Server-Side Price Calculation
- Retrieved menu item prices from the database.
- Calculated individual item totals and the overall order total on the server.
- Prevented reliance on client-provided order totals.

### Order Status Management
- Implemented `PATCH /orders/:id/status`.
- Added validation for permitted status transitions.
- Prevented invalid transitions from modifying the existing order status.

### Order Retrieval
- Implemented `GET /orders`.
- Restricted order access based on the authenticated user's company and outlet.

### Database and Security
- Added Order and OrderItem models to the Prisma schema.
- Created and applied the database migration.
- Integrated authentication and role-based permissions.
- Enforced tenant-level data isolation.

## 3. Testing and Validation

- TypeScript build completed successfully.
- All 126 automated tests passed.
- Verified order creation and server-side total calculation.
- Tested all four supported order sources.
- Verified invalid status transitions are rejected.
- Tested tenant isolation between companies.

## 4. Deliverables

- Order management service
- Order management API routes
- Prisma schema updates and migration
- Automated test coverage

## 5. GitHub Contribution

**Branch:** `nandini-work`  
**Commit:** `e63ac8a`  
**Commit Message:** `feat: implement order management`  
**Pull Request:** Created for review against `main`.

## 6. Completion Summary

Successfully implemented and tested the core Order Management functionality for Week 2, covering order creation, database-driven pricing, order retrieval, status validation, and tenant-aware access control.