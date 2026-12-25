import { type BillState, nameOf, parseNumber, splitBill } from "@/lib/calculators";
import {
  Actions,
  AddButton,
  change,
  CurrencyField,
  formatMoney,
  Heading,
  Layout,
  Modes,
  nextId,
  Notice,
  RemoveButton,
  ResultRow,
  Sharers,
  TextField,
  toggle,
  useCalculator,
} from "./ui";

const example: BillState = {
  currency: "USD",
  mode: "equal",
  amount: "120",
  count: "4",
  people: [
    { id: 1, name: "Alex" },
    { id: 2, name: "Mei" },
    { id: 3, name: "Sam" },
  ],
  items: [
    { id: 1, what: "Pizza to share", amount: "36", except: [] },
    { id: 2, what: "Steak", amount: "32", except: [1, 2] },
    { id: 3, what: "Wine", amount: "28", except: [3] },
  ],
  tax: "9.60",
  tip: "20",
  discount: "",
};

export default function BillSplit({ signup }: { signup: string }) {
  const [state, update] = useCalculator(example);
  const { currency, people, items } = state;
  const { subtotal, tax, tip, discount, total, shares, unshared } = splitBill(state);
  const byItem = state.mode === "items";
  const money = (minor: number) => formatMoney(minor, currency);
  const names = people.map((_, index) => nameOf(people, index));

  // Equal shares can still differ by a cent.
  const highest = Math.max(...shares);
  const atHighest = shares.filter((share) => share === highest).length;

  return (
    <Layout
      inputs={
        <>
          <Modes
            label="How to split"
            value={byItem ? "items" : "equal"}
            onChange={(mode) => update({ mode })}
            options={[
              { value: "equal", label: "Split equally" },
              { value: "items", label: "Split by item" },
            ]}
          />

          {byItem ? (
            <>
              <div>
                <Heading>Who's splitting?</Heading>
                <ul class="space-y-2">
                  {people.map(({ id, name }, index) => (
                    <li key={id} class="flex gap-2">
                      <div class="flex-1">
                        <TextField
                          bare
                          label={`Person ${index + 1}`}
                          placeholder={`Person ${index + 1}`}
                          value={name}
                          onChange={(value) => update({ people: change(people, id, { name: value }) })}
                        />
                      </div>
                      <RemoveButton
                        label={`Remove ${names[index]}`}
                        disabled={people.length < 2}
                        onClick={() => update({ people: people.filter((person) => person.id !== id) })}
                      />
                    </li>
                  ))}
                </ul>
                <div class="mt-3">
                  <AddButton onClick={() => update({ people: [...people, { id: nextId(people), name: "" }] })}>Add a person</AddButton>
                </div>
              </div>

              <div>
                <Heading>What did you have?</Heading>
                <p class="mb-4 text-sm text-muted-foreground">Tap a name to leave someone out of an item.</p>
                <ul class="space-y-5">
                  {items.map(({ id, what, amount, except }, index) => (
                    <li key={id} class="space-y-3 border-b border-border pb-5">
                      <div class="flex gap-2">
                        <div class="grid flex-1 grid-cols-[1fr_6.5rem] gap-2">
                          <TextField
                            bare
                            label={`Item ${index + 1}`}
                            placeholder="Item"
                            value={what}
                            onChange={(value) => update({ items: change(items, id, { what: value }) })}
                          />
                          <TextField
                            bare
                            number
                            label={`Price of ${what || `item ${index + 1}`}`}
                            placeholder="Price"
                            value={amount}
                            onChange={(value) => update({ items: change(items, id, { amount: value }) })}
                          />
                        </div>
                        <RemoveButton
                          label={`Remove ${what || `item ${index + 1}`}`}
                          disabled={items.length < 2}
                          onClick={() => update({ items: items.filter((item) => item.id !== id) })}
                        />
                      </div>
                      <Sharers
                        people={people}
                        names={names}
                        except={except}
                        what={what || `item ${index + 1}`}
                        onToggle={(person) => update({ items: change(items, id, { except: toggle(except, person) }) })}
                      />
                    </li>
                  ))}
                </ul>
                <div class="mt-4">
                  <AddButton onClick={() => update({ items: [...items, { id: nextId(items), what: "", amount: "", except: [] }] })}>
                    Add an item
                  </AddButton>
                </div>
              </div>
            </>
          ) : (
            <div class="grid grid-cols-2 gap-4">
              <TextField number label="Bill before tax" value={state.amount} onChange={(amount) => update({ amount })} />
              <TextField number label="People" value={state.count} onChange={(count) => update({ count })} />
            </div>
          )}

          <div class="grid grid-cols-2 gap-4">
            <TextField number label="Tax" placeholder="0" value={state.tax} onChange={(tax) => update({ tax })} />
            <TextField number label="Tip" suffix="%" placeholder="0" value={state.tip} onChange={(value) => update({ tip: value })} />
            <TextField number label="Discount" placeholder="0" value={state.discount} onChange={(discount) => update({ discount })} />
            <CurrencyField value={currency} onChange={(value) => update({ currency: value })} />
          </div>
        </>
      }
      result={
        <>
          {byItem ? (
            <>
              <h2 class="text-lg font-semibold">Each person pays</h2>
              <dl class="mt-4">
                {shares.map((share, index) => (
                  <ResultRow key={people[index]!.id} label={names[index]!} value={money(share)} />
                ))}
              </dl>
            </>
          ) : (
            <>
              <h2 class="text-lg font-semibold">Each person pays</h2>
              <p class="display mt-2 text-6xl break-words" aria-live="polite">{money(highest)}</p>
              {atHighest < shares.length && (
                <p class="mt-3 text-sm">
                  It doesn't divide evenly: {atHighest} {atHighest === 1 ? "pays" : "pay"} {money(highest)} and {shares.length - atHighest}{" "}
                  {shares.length - atHighest === 1 ? "pays" : "pay"} {money(highest - 1)}.
                </p>
              )}
            </>
          )}
          <dl class="mt-5">
            <ResultRow label={byItem ? "Items" : "Bill"} value={money(subtotal)} />
            {tax > 0 && <ResultRow label="Tax" value={money(tax)} />}
            {tip > 0 && <ResultRow label={`Tip (${parseNumber(state.tip)}%)`} value={money(tip)} />}
            {discount > 0 && <ResultRow label="Discount" value={`-${money(discount)}`} />}
            <ResultRow label="Total" value={money(total)} />
          </dl>
          {unshared && <Notice>An item has nobody sharing it. Pick at least one person, or its cost lands on everyone else.</Notice>}
          <Actions state={state} signup={signup} label="Split the next one in Tab It" />
        </>
      }
    />
  );
}
