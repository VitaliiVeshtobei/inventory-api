# Inventory API

Inventory management for a small shop: what is in stock, and who works with it.

## Language

**Employee**:
A person who works for the shop and has access to the API, whatever their job: warehouse, sales or owner.
_Avoid_: User, warehouse worker, staff member, account

**Deactivated employee**:
An employee who no longer has access to the API but stays on record, so that past work can still be traced to them.
_Avoid_: Deleted employee, blocked employee
