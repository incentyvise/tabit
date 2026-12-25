import { nameOf, settleTrip, type TripState } from "@/lib/calculators";
import {
  Actions,
  AddButton,
  change,
  CurrencyField,
  formatMoney,
  Heading,
  Layout,
  nextId,
  Notice,
  RemoveButton,
  ResultRow,
  SelectField,
  Sharers,
  TextField,
  toggle,
  useCalculator,
} from "./ui";

const example: TripState = {
  currency: "EUR",
  people: [
    { id: 1, name: "Alex" },
    { id: 2, name: "Mei" },
    { id: 3, name: "Sam" },
  ],
  expenses: [
    { id: 1, what: "Apartment", amount: "300", payer: 1, except: [] },
    { id: 2, what: "Dinner", amount: "90", payer: 2, except: [] },
    { id: 3, what: "Taxi", amount: "20", payer: 3, except: [1] },
  ],
};

export default function TripExpenses({ signup }: { signup: string }) {
  const [state, update] = useCalculator(example);
  const { currency, people, expenses } = state;
  const { total, balances, transfers, unshared } = settleTrip(state);
  const money = (minor: number) => formatMoney(minor, currency);
  const names = people.map((_, index) => nameOf(people, index));

  const removePerson = (id: number) => {
    const rest = people.filter((person) => person.id !== id);
    update({
      people: rest,
      expenses: expenses.map((expense) => (expense.payer === id ? { ...expense, payer: rest[0]!.id } : expense)),
    });
  };

  return (
    <Layout
      inputs={
        <>
          <div>
            <Heading>Who's on the trip?</Heading>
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
                  <RemoveButton label={`Remove ${names[index]}`} disabled={people.length < 3} onClick={() => removePerson(id)} />
                </li>
              ))}
            </ul>
            <div class="mt-3 flex flex-wrap items-end justify-between gap-4">
              <AddButton onClick={() => update({ people: [...people, { id: nextId(people), name: "" }] })}>Add a person</AddButton>
              <div class="w-32"><CurrencyField value={currency} onChange={(value) => update({ currency: value })} /></div>
            </div>
          </div>

          <div>
            <Heading>What was paid for?</Heading>
            <p class="mb-4 text-sm text-muted-foreground">Tap a name to leave someone out of a cost.</p>
            <ul class="space-y-5">
              {expenses.map(({ id, what, amount, payer, except }, index) => {
                const label = what || `expense ${index + 1}`;
                return (
                  <li key={id} class="space-y-3 border-b border-border pb-5">
                    <div class="flex gap-2">
                      <div class="grid flex-1 grid-cols-[1fr_6.5rem] gap-2 sm:grid-cols-[1fr_6.5rem_9rem]">
                        <TextField
                          bare
                          label={`Expense ${index + 1}`}
                          placeholder="Expense"
                          value={what}
                          onChange={(value) => update({ expenses: change(expenses, id, { what: value }) })}
                        />
                        <TextField
                          bare
                          number
                          label={`Cost of ${label}`}
                          placeholder="Cost"
                          value={amount}
                          onChange={(value) => update({ expenses: change(expenses, id, { amount: value }) })}
                        />
                        <div class="col-span-2 sm:col-span-1">
                          <SelectField
                            bare
                            label={`Who paid for ${label}?`}
                            value={String(payer)}
                            onChange={(value) => update({ expenses: change(expenses, id, { payer: Number(value) }) })}
                            options={people.map((person, i) => ({ value: String(person.id), label: `${names[i]} paid` }))}
                          />
                        </div>
                      </div>
                      <RemoveButton
                        label={`Remove ${label}`}
                        disabled={expenses.length < 2}
                        onClick={() => update({ expenses: expenses.filter((expense) => expense.id !== id) })}
                      />
                    </div>
                    <Sharers
                      people={people}
                      names={names}
                      except={except}
                      what={label}
                      onToggle={(person) => update({ expenses: change(expenses, id, { except: toggle(except, person) }) })}
                    />
                  </li>
                );
              })}
            </ul>
            <div class="mt-4">
              <AddButton
                onClick={() =>
                  update({ expenses: [...expenses, { id: nextId(expenses), what: "", amount: "", payer: people[0]!.id, except: [] }] })
                }
              >
                Add an expense
              </AddButton>
            </div>
          </div>
        </>
      }
      result={
        <>
          <h2 class="text-lg font-semibold">Who pays whom</h2>
          {transfers.length > 0 ? (
            <dl class="mt-4">
              {transfers.map(({ from, to, amount }) => (
                <ResultRow key={`${from}-${to}`} label={`${names[from]} pays ${names[to]}`} value={money(amount)} />
              ))}
            </dl>
          ) : (
            <p class="mt-3">Nobody owes anything.</p>
          )}
          <h3 class="mt-6 font-semibold">Balances</h3>
          <dl class="mt-3">
            {balances.map((balance, index) => (
              <ResultRow
                key={people[index]!.id}
                label={names[index]!}
                value={balance === 0 ? "Even" : `${balance > 0 ? "Gets back" : "Owes"} ${money(Math.abs(balance))}`}
              />
            ))}
            <ResultRow label="Trip total" value={money(total)} />
          </dl>
          {unshared && <Notice>An expense has nobody sharing it, so it's left out. Pick at least one person.</Notice>}
          <Actions state={state} signup={signup} label="Track your next trip in Tab It" />
        </>
      }
    />
  );
}
