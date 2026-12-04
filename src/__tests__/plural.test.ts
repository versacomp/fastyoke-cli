import { describe, it, expect } from 'vitest';
import { entityNames, pluralize } from '../plural.js';

describe('pluralize', () => {
  it.each([
    ['Widget', 'Widgets'],
    ['Delivery', 'Deliveries'],
    ['Day', 'Days'],
    ['Address', 'Addresses'],
    ['Box', 'Boxes'],
    ['Batch', 'Batches'],
    ['Status', 'Statuses'],
    ['Person', 'People'],
    ['Analysis', 'Analyses'],
    ['Shelf', 'Shelves'],
    ['Chief', 'Chiefs'],
    ['Photo', 'Photos'],
    ['Quiz', 'Quizzes'],
    ['PurchaseOrder', 'PurchaseOrders'],
    ['InventoryItem', 'InventoryItems'],
    ['Category', 'Categories'],
    ['Knife', 'Knives'],
    ['WorkOrderStatus', 'WorkOrderStatuses'],
    ['SalesPerson', 'SalesPeople'],
    ['SKU', 'SKUs'],
    ['Series', 'Series'],
    ['Equipment', 'Equipment'],
    ['delivery', 'deliveries'],
  ])('%s → %s', (singular, plural) => {
    expect(pluralize(singular)).toBe(plural);
  });
});

describe('entityNames', () => {
  it('derives the route and list hook from the plural', () => {
    expect(entityNames('Delivery')).toEqual({ plural: 'Deliveries', route: 'deliveries', listHook: 'Deliveries' });
  });

  it('gives an uncountable noun a List hook so it cannot collide with use<Name>', () => {
    expect(entityNames('Equipment')).toEqual({ plural: 'Equipment', route: 'equipment', listHook: 'EquipmentList' });
  });
});
