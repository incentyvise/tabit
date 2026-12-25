import { nameOf, type RentState, splitRent } from "@/lib/calculators";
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
  TextField,
  useCalculator,
} from "./ui";

const example: RentState = {
  currency: "USD",
  mode: "income",
  rent: "2400",
  homeSize: "900",
  people: [
    { id: 1, name: "Alex", income: "6000", room: "180" },
    { id: 2, name: "Mei", income: "4000", room: "120" },
  ],
};

export default function RentSplit({ signup }: { signup: string }) {
  const [state, update] = useCalculator(example);
  const { currency, people, mode } = state;
  const { rent, shares, ready } = splitRent(state);
  const byRoom = mode === "room";
  const byIncome = mode === "income";
  const names = people.map((_, index) => nameOf(people, index));

  return (
    <Layout
      inputs={
        <>
          <Modes
            label="How to split"
            value={mode}
            onChange={(value) => update({ mode: value })}
            options={[
              { value: "income", label: "By income" },
              { value: "room", label: "By room" },
              { value: "equal", label: "Equally" },
            ]}
          />

          <div class="grid grid-cols-2 gap-4">
            <TextField number label="Monthly rent" value={state.rent} onChange={(value) => update({ rent: value })} />
            <CurrencyField value={currency} onChange={(value) => update({ currency: value })} />
          </div>

          <div>
            <Heading>{byIncome ? "Who earns what?" : byRoom ? "How big is each bedroom?" : "Who's sharing?"}</Heading>
            <ul class="space-y-2">
              {people.map(({ id, name, income, room }, index) => (
                <li key={id} class="flex gap-2">
                  <div class={`grid flex-1 gap-2 ${byIncome || byRoom ? "grid-cols-2" : ""}`}>
                    <TextField
                      bare
                      label={`Person ${index + 1}`}
                      placeholder={`Person ${index + 1}`}
                      value={name}
                      onChange={(value) => update({ people: change(people, id, { name: value }) })}
                    />
                    {byIncome && (
                      <TextField
                        bare
                        number
                        label={`Income for ${names[index]}`}
                        placeholder="Income"
                        value={income}
                        onChange={(value) => update({ people: change(people, id, { income: value }) })}
                      />
                    )}
                    {byRoom && (
                      <TextField
                        bare
                        number
                        label={`Bedroom size for ${names[index]}`}
                        placeholder="Size"
                        value={room}
                        onChange={(value) => update({ people: change(people, id, { room: value }) })}
                      />
                    )}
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
              <AddButton onClick={() => update({ people: [...people, { id: nextId(people), name: "", income: "", room: "" }] })}>
                Add a person
              </AddButton>
            </div>
            {byIncome && (
              <p class="mt-4 text-sm leading-relaxed text-muted-foreground">Monthly or yearly, before or after tax. Just use the same for everyone.</p>
            )}
          </div>

          {byRoom && (
            <div>
              <TextField number label="Whole home (optional)" value={state.homeSize} onChange={(homeSize) => update({ homeSize })} />
              <p class="mt-3 text-sm leading-relaxed text-muted-foreground">
                Use square feet or square metres, the same for each. With the whole home filled in, the kitchen, bathroom and
                other shared space is split equally.
              </p>
            </div>
          )}
        </>
      }
      result={
        <>
          <h2 class="text-lg font-semibold">Each person pays, per month</h2>
          <dl class="mt-4">
            {shares.map((share, index) => (
              <ResultRow
                key={people[index]!.id}
                label={names[index]!}
                note={rent > 0 ? `${((share / rent) * 100).toFixed(1)}% of the rent` : undefined}
                value={formatMoney(share, currency)}
              />
            ))}
            <ResultRow label="Rent" value={formatMoney(rent, currency)} />
          </dl>
          {!ready && <Notice>Add at least one income to see the split.</Notice>}
          <Actions state={state} signup={signup} label="Make it repeat in Tab It" />
        </>
      }
    />
  );
}
