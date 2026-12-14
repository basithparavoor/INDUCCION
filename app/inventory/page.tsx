import ModulePage from "@/components/ModulePage";

export default function Inventory() {
  return (
    <ModulePage
      title="Inventory & Procurement"
      description="Track camp materials, requested quantities, stock levels, notes, and purchasing status."
      table="inventory_items"
      moduleKey="inventory"
      columns={[
        { key: "category", label: "Category" },
        { key: "item_name", label: "Item" },
        { key: "quantity_required", label: "Required" },
        { key: "quantity_available", label: "Available" },
        { key: "status", label: "Status" },
        { key: "notes", label: "Notes", defaultVisible: false },
      ]}
      fields={[
        { key: "category", label: "Category", required: true },
        { key: "item_name", label: "Item name", required: true },
        { key: "quantity_required", label: "Required quantity", type: "number" },
        { key: "quantity_available", label: "Available quantity", type: "number" },
        {
          key: "status",
          label: "Procurement status",
          type: "select",
          options: [
            { value: "pending", label: "Pending" },
            { value: "quantity_to_confirm", label: "Quantity to confirm" },
            { value: "procured", label: "Procured" },
            { value: "ready", label: "Ready" },
          ],
        },
        { key: "notes", label: "Procurement notes", type: "textarea" },
      ]}
      statusFilterKey="status"
      statusFilterOptions={["pending", "quantity_to_confirm", "procured", "ready"]}
    />
  );
}
