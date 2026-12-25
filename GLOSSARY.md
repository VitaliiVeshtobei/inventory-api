# Inventory API

Inventory management for a small shop: what is in stock, and who works with it.

## Language

**Employee**:
A person who works for the shop and has access to the API, whatever their job: warehouse, sales or owner.
_Avoid_: User, warehouse worker, staff member, account

**Deactivated employee**:
An employee who no longer has access to the API but stays on record, so that past work can still be traced to them.
_Avoid_: Deleted employee, blocked employee

**Product**:
A kind of goods the shop keeps in stock, identified by its SKU and counted in one unit of measure.
_Avoid_: Item, goods, article

**SKU**:
The code an employee gives a product to tell it apart from all others. Letter case does not matter.
_Avoid_: Article number, product code

**Archived product**:
A product the shop no longer works with but keeps on record, so that its movements can still be traced.
_Avoid_: Deleted product, inactive product

**Movement**:
A permanent record that a quantity of one product entered or left the warehouse, and which employee recorded it. It is either a receipt or an issue; a mistake is corrected by an opposite movement.
_Avoid_: Transaction, operation, stock change

**Receipt**:
A movement that brings a product into the warehouse.
_Avoid_: Delivery, arrival, purchase

**Issue**:
A movement that takes a product out of the warehouse for any reason: sale, damage, loss or the shop's own use.
_Avoid_: Write-off, sale, shipment

**Stock**:
The quantity of a product in the warehouse now: all its receipts minus all its issues. It is never negative.
_Avoid_: Balance, remainder, inventory level
