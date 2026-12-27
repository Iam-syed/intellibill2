import { DatePicker } from "@/components/ui/calendar";

type InvoiceMetaProps = {
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  onDueDateChange: (dueDate: string) => void;
};

const formatDisplayDate = (dateValue: string) => {
  const date = new Date(`${dateValue}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dateValue;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
};

export default function InvoiceMeta({
  invoiceNumber,
  invoiceDate,
  dueDate,
  onDueDateChange,
}: InvoiceMetaProps) {
  return (
    <div className="invoice-meta-strip">
      <div className="meta-readout">
        <span>Invoice</span>
        <strong>{invoiceNumber}</strong>
      </div>

      <div className="meta-readout">
        <span>Invoice Date</span>
        <strong>{formatDisplayDate(invoiceDate)}</strong>
      </div>

      <label className="due-date-control">
        Due date
        <DatePicker
          value={dueDate}
          onChange={onDueDateChange}
          ariaLabel="Invoice due date"
          clearable
        />
      </label>
    </div>
  );
}
