import { CURATED_CURRENCIES, getCurrency } from "shared";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export function CurrencySelect({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} className="h-12">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-h-60">
        {CURATED_CURRENCIES.map((code) => {
          const c = getCurrency(code);
          return (
            <SelectItem key={code} value={code}>
              {code} - {c?.name ?? code} ({c?.symbol ?? ""})
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}
