# TableTurn – Week 1 Completion Summary

## 1. Project Overview

TableTurn is an ordering and kitchen management system being developed for Sunset Shacks LLP. The project aims to support restaurant operations across four beach shack outlets in North Goa.

The first release focuses on the core ordering and kitchen workflow, including staff login, outlet and tab management, menu items, order placement, and kitchen/bar ticket handling.

## 2. Project Objectives

- Support staff login and outlet-based operations.
- Manage menu items and their prices.
- Allow staff to create and manage customer tabs.
- Support order placement and ticket routing.
- Ensure tickets remain available after refresh or reconnection.
- Apply the agreed business rules for pricing, GST and payments.

## 3. Client Requirements and Confirmed Business Rules

The following requirements and business rules were clarified during the Week 1 design phase:

- **Happy-hour pricing:** Eligible bar items without a specified happy-hour price use 70% of the normal price, rounded to the nearest ₹10. Food items are excluded.
- **Missing prices:** Items with MRP or blank prices must be flagged. No default price should be assigned, and such items must not be published until confirmed.
- **Outlet normalization:** ANJUM maps to Anjuna. Station-name variants should be normalized to canonical station names while preserving the original source values.
- **Pizza routing:** Morjim pizza items are routed to the Kitchen as a working assumption.
- **GST:** Food – 5%; Bar – 18%; Beach rentals – 18%. Ambiguous or conflicting records must be flagged.
- **Part payments:** Part payments are allowed. The tab remains open while a balance is outstanding.
- **Currency and payment:** Bills are in INR, and card payments are supported. Foreign currency is not required.
- **Bill GST presentation:** A single GST line is the current working assumption.

## 4. Design Decisions and Assumptions

The Week 1 design documented the proposed system structure, data model, menu import approach, acceptance targets and project risks.

The following areas were identified for careful handling:

- Missing or MRP-based menu prices.
- Duplicate menu codes and item identity.
- Outlet and station-name normalization.
- Outlet-specific ticket routing.
- GST calculation and bill presentation.
- Partial payments and outstanding tab balances.

These decisions and assumptions should be followed according to the approved design and updated if the client provides further clarification.

## 5. Design Document Preparation and Client Approval

The Week 1 design document was prepared to establish the system's initial architecture, data model, menu import approach, business rules, measurable acceptance criteria and project risks.

I contributed to preparing and refining the design documentation, incorporating the client's clarifications and documenting the agreed business rules and working assumptions.

Milestone achieved: The design documentation prepared for Week 1 was reviewed and approved by the client, Sunset Shacks LLP. This approval established the design baseline for the next stage of project implementation.

## 6. Week 1 Completion Summary

The following activities were completed during Week 1:

- Reviewed the project requirements and operational workflow.
- Identified the core ordering and kitchen management requirements.
- Documented client clarifications and business rules.
- Recorded key design decisions and working assumptions.
- Prepared and refined the design document.
- Reached the design approval milestone.

## 7. Next Stage

The next stage is to begin implementation according to the approved design and the team's planned schedule.

The initial working slice focuses on:

1. Staff login.
2. One outlet/place and one customer tab.
3. Adding one drink to an order.
4. Sending the ticket to the bar screen.
5. Ensuring the ticket remains available after refresh or reconnection.

---

**Project:** TableTurn – Release 1.0  
**Client:** Sunset Shacks LLP  
**Milestone:** Week 1 – Design and Requirements Completion  

**Document prepared by:** Kapa Nandini  
**GitHub:** [@KapaNandini](https://github.com/KapaNandini)  
**Contribution:** Week 1 project documentation and requirements summary

---
