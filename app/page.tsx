import Link from "next/link";
import { HowItDecides } from "@/components/how-it-decides";
import { KitchensDemo } from "@/components/kitchens-demo";
import { ReplayChart, type ReplayDay } from "@/components/replay-chart";
import { SheetPreview } from "@/components/sheet-preview";
import { SimplerRules } from "@/components/simpler-rules";
import { TradeoffChart } from "@/components/tradeoff-chart";
import { YearChart, type YearResult } from "@/components/year-chart";
import evidence from "@/data/site/evidence.json";
import example from "@/data/site/example.json";
import experiments from "@/data/site/experiments.json";
import one from "@/data/site/one-kitchen.json";
import replay from "@/data/site/replay.json";
import { formatDay } from "@/engine/dates";
import type { Tally } from "@/engine/policy";
import { change, number, percent } from "@/lib/format";

/** Indicative ingredient cost per meal, from the city's own 2020 report. */
const EUROS_PER_MEAL = 1.65;

const [ordering, cooking] = evidence.horizons;
const { sharedReserve } = experiments;
const simpler = experiments.simpler.find((s) => s.horizon === cooking.horizon)!;

const changeIn = (entry: typeof cooking, key: "surplus" | "missing") =>
  entry.headline.ladle[key] / entry.headline.planner[key] - 1;

export default function Home() {
  const { headline } = cooking;
  const avoided = ordering.headline.planner.surplus - ordering.headline.ladle.surplus;
  const days = ordering.headline.days;
  const nearest = headline.choices.reduce(
    (best, tally, i) =>
      Math.abs(tally.missing - headline.ladle.missing) <
      Math.abs(headline.choices[best].missing - headline.ladle.missing) ? i : best,
    0,
  );

  return (
    <div className="mx-auto max-w-6xl px-5">
      <section className="pb-24 pt-10 sm:pt-16">
        <div className="grid items-end gap-x-16 gap-y-7 lg:grid-cols-[1.25fr_1fr]">
          <h1 className="display">Cook for who is&nbsp;coming.</h1>
          <div className="lg:pb-2">
            <p className="max-w-md text-xl leading-snug tracking-[-0.016em] text-soft">
              On the same day, some school kitchens order too many lunches and others too few. Ladle learns how each
              kitchen’s orders tend to miss, then corrects them.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/plan" className="pressable button button-primary">Try it with real data</Link>
              <a href="#evidence" className="pressable button button-quiet">See the evidence</a>
            </div>
          </div>
        </div>
        <div className="mt-12 sm:mt-16">
          <KitchensDemo
            kitchens={example.list}
            caption={`${example.list.length} school kitchens in Nantes, France, on ${formatDay(example.day)}`}
            arrive
          />
        </div>
      </section>

      <section id="method" className="py-20 sm:py-28">
        <h2 className="heading">How Ladle decides</h2>
        <div className="mt-10 sm:mt-14">
          <HowItDecides kitchen={{ ...one, date: formatDay(one.day, "short") }} />
        </div>
      </section>

      <section id="evidence" className="py-20 sm:py-28">
        <h2 className="heading max-w-4xl">
          {percent(-changeIn(cooking, "surplus"), 0)} fewer meals left over, with no more short&nbsp;overall.
        </h2>
        <p className="mt-6 max-w-2xl text-xl leading-snug tracking-[-0.016em] text-soft">
          Nantes publishes what each school kitchen ordered and what was eaten. We replayed {headline.days} normal
          school days from 2013 to 2016 in order. For each one, Ladle saw only what was known when the decision had
          to be made.
        </p>

        <div className="mt-14 grid items-center gap-x-16 gap-y-12 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <table className="w-full text-left tabular-nums">
              <thead className="small text-soft">
                <tr>
                  <th scope="col" className="pb-3 font-medium">When Ladle plans</th>
                  <th scope="col" className="pb-3 text-right font-medium">Left over</th>
                  <th scope="col" className="pb-3 pl-5 text-right font-medium">Short</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { entry: ordering, title: "14 days ahead", detail: "when ingredients are ordered" },
                  { entry: cooking, title: "3 days ahead", detail: "when a central kitchen cooks" },
                ].map(({ entry, title, detail }) => (
                  <tr key={title} className="border-t border-line align-top">
                    <th scope="row" className="py-5 pr-3 font-medium">
                      {title}
                      <span className="small block font-normal text-soft">{detail}</span>
                    </th>
                    {(["surplus", "missing"] as const).map((key) => (
                      <td key={key} className="py-5 pl-5 text-right">
                        <span className="block text-2xl font-semibold leading-tight tracking-[-0.02em] sm:text-3xl">{change(changeIn(entry, key))}</span>
                        <span className="tiny whitespace-nowrap text-soft">
                          {change(entry.headline.interval[key][0])} to {change(entry.headline.interval[key][1])}
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="small border-t border-line pt-4 text-soft">
              The smaller figures show how far luck could move each result: 95% of random redraws of the days fall
              inside. For meals short that range reaches zero, so we claim no improvement there. Days with a strike
              notice are left out.
            </p>
            <p className="mt-6">
              Planning 14 days ahead avoids {number(avoided)} leftover meals over those days, about{" "}
              {number(avoided / days)} a day. At the city’s indicative €1.65 a meal, that is about €
              {number(Math.round((avoided * EUROS_PER_MEAL) / 1000) * 1000)} of ingredients.
            </p>
          </div>
          <div className="panel p-5 sm:p-8">
            <h3 className="title mb-6">Down and to the left is better</h3>
            <TradeoffChart
              planner={headline.planner as Tally}
              choices={headline.choices as Tally[]}
              choice={nearest}
              plannerLabel="Planners"
              ladleLabel="Ladle"
            />
          </div>
        </div>

        <div className="mt-14">
          <ReplayChart days={replay as ReplayDay[]} />
        </div>

        <div className="mt-20 grid items-center gap-x-16 gap-y-10 lg:grid-cols-2">
          <div>
            <h3 className="heading text-[clamp(1.6rem,3vw,2.25rem)]">Simpler rules don’t get there.</h3>
            <p className="mt-4 max-w-md text-soft">
              We gave four simple rules their best setting with hindsight, which Ladle never gets. Then we compared
              the change in meals left over, with the same number of meals short.
            </p>
          </div>
          <SimplerRules rules={simpler.rules} ladle={simpler.ladle} />
        </div>
      </section>

      <section id="limits" className="py-20 sm:py-28">
        <div className="grid items-center gap-x-16 gap-y-12 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <h2 className="heading">We threw away our best&nbsp;number.</h2>
            <p className="mt-6 max-w-lg text-xl leading-snug tracking-[-0.016em] text-soft">
              Our first version held one shared reserve for the whole city. On paper it cut leftovers by{" "}
              {percent(-sharedReserve.change, 0)}. Then we counted the kitchens that would need a delivery during
              lunch: {sharedReserve.deliveries} of {sharedReserve.kitchens}, on a typical day. So we rebuilt Ladle to
              judge each kitchen on its own.
            </p>
          </div>
          <div
            role="img"
            aria-label={`${sharedReserve.deliveries} of ${sharedReserve.kitchens} kitchens would need a delivery`}
            className="grid grid-cols-11 gap-2.5 sm:gap-4"
          >
            {Array.from({ length: sharedReserve.kitchens }, (_, i) => (
              <span key={i} className={`aspect-square rounded-full ${i < sharedReserve.deliveries ? "bg-ink" : "bg-sunken"}`} />
            ))}
          </div>
        </div>

        <h3 className="heading mt-24 text-[clamp(1.6rem,3vw,2.25rem)]">What we don’t claim</h3>
        <dl className="mt-8 border-b border-line">
          <Limit title="That nobody was left hungry">
            “Short” means more meals were eaten than ordered. The records can’t show whether a kitchen found more food
            or a child went without.
          </Limit>
          <Limit title="That every kitchen is better off">
            About {(headline.ladle.short / headline.days).toFixed(0)} kitchens a day come up short by some amount, up
            from {(headline.planner.short / headline.days).toFixed(0)}. On {headline.worseDays} of {headline.days} days
            the city as a whole was shorter with Ladle than without. The slider moves every kitchen toward caution.
          </Limit>
          <Limit title="That it always leaves less">
            After 2016, Ladle left more food, not less. The records show orders far below meals eaten, so it raised
            them. The city’s own report describes a clear surplus in 2018–19, so the two were probably counted
            differently. Those years are in the chart below, not in the headline.
          </Limit>
          <Limit title="That this is a trial">
            Nobody has cooked from these numbers, and we chose Ladle’s settings while looking at 2013 to 2016. A
            leftover meal is also not always thrown away: Nantes gives some to charities. The next step is a real
            kitchen with a scale.
          </Limit>
        </dl>
        <div className="mt-14">
          <YearChart years={cooking.years as YearResult[]} />
        </div>
      </section>

      <section className="grid items-center gap-x-16 gap-y-10 py-20 sm:py-28 lg:grid-cols-2">
        <div>
          <h2 className="heading">Try it on your kitchens.</h2>
          <p className="mt-5 max-w-md text-xl leading-snug tracking-[-0.016em] text-soft">
            One spreadsheet is enough. Leave the served column empty for the days you want to plan. The file is read in
            your browser and never uploaded.
          </p>
          <Link href="/plan" className="pressable button button-primary mt-7">Make a plan</Link>
        </div>
        <SheetPreview />
      </section>
    </div>
  );
}

function Limit({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-16 gap-y-1.5 border-t border-line py-6 md:grid-cols-[1fr_1.6fr]">
      <dt className="font-semibold">{title}</dt>
      <dd className="text-soft">{children}</dd>
    </div>
  );
}
