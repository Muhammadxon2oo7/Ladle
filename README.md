<img src="docs/logo.svg" width="42" height="56" alt="">

# Ladle

Ladle helps school kitchens cook the right number of lunches. It learns how each kitchen's orders tend to miss, then corrects the next ones.

**[Try the live demo](https://me-ladle.vercel.app)**: choose *Make a plan*, then *Open the sample*.

![One day in 88 school kitchens. Filled circles are meals left over, rings are kitchens that ordered too few.](docs/home.png)

## The problem

School lunches are ordered two to three weeks before anyone knows who will eat them. To be safe, planners add a few meals to every order. The result is uneven: on the same day, some kitchens have lunches left over while others have ordered too few.

It adds up. In 2018–19 the city of Nantes, France counted about 1,350 surplus school meals a day.

Cutting every order by the same share does not help, because it takes meals from the kitchens that are already short. Each kitchen misses in its own way.

## What Ladle does

1. Open an Excel or CSV file with past orders and the number of meals eaten.
2. Ladle suggests an order for every kitchen on each coming day.
3. Move one slider to be more or less careful. A chart shows what each setting would have done over the last 60 days.
4. Download the order.

If no setting would have kept shortages as low as the planner's own orders, Ladle says so and keeps the original order. The file is processed in the browser and never uploaded.

![The planning page: the suggested total, the reason for it, and the result of each setting over the last 60 days.](docs/plan.png)

## Results

Ladle was tested on public data from Nantes by replaying 340 normal school days between 2013 and 2016, in about 88 kitchens. For each day it saw only what was known when the order had to be made.

| Order made | Meals left over | Meals short |
|---|---|---|
| 14 days ahead | **18% fewer** (15 to 21%) | 6% fewer (13% fewer to 1% more) |
| 3 days ahead | **24% fewer** (22 to 27%) | 5% fewer (14% fewer to 4% more) |

The brackets are 95% intervals. For meals short they include zero, so the fair reading is that leftovers fell and shortages did not grow overall.

Ordering 14 days ahead, that is 52,820 fewer leftover meals, or about 155 a day. At the city's estimate of €1.65 of ingredients per meal, it is worth about €87,000.

Four simpler rules were tested on the same days, each with its best setting picked afterwards and the same number of meals short. The best of them cut leftovers by 7% at 3 days ahead, against Ladle's 24%.

### Limits

- **Shortages spread out.** Two or three more kitchens a day come up short by some amount. On 150 of the 340 days, the city as a whole was shorter with Ladle than without it (3 days ahead).
- **"Short" does not mean a child went hungry.** It means more meals were eaten than ordered. The data does not show how the kitchen coped.
- **Results after 2016 differ.** In those years Ladle cut shortages sharply but left more food over. The records show orders far below meals eaten, which contradicts the city's own report, so they were probably counted differently. They are shown on the site and kept out of the figures above.
- **This is a replay, not a trial.** The settings were chosen while looking at 2013 to 2016, and no kitchen has cooked from these numbers yet.

## How it works

**It starts from the planner's order.** Planners know about trips and events, so Ladle does not replace them. It learns the ratio of meals eaten to meals ordered, by kitchen, weekday and season.

**It estimates what is enough, not what is average.** An average would leave about half the kitchens short. Gradient-boosted trees with quantile loss estimate how many meals would be enough on 60%, 75%, 86% and 95% of similar days.

**It limits shortages first.** Ladle replays the last 60 known days and takes the leanest level that left no more meals short than the planner did.

An earlier version kept one shared reserve for the whole city. It cut leftovers by 47% on paper, but 42 of the 88 kitchens would have needed a delivery during lunch on a typical day. That is why every kitchen is now planned on its own.

## Getting started

You need Node.js 22 or newer. There are no accounts or API keys.

```bash
git clone https://github.com/Muhammadxon2oo7/Ladle.git
cd Ladle
npm install
npm run dev
```

Open http://localhost:3000, choose **Make a plan**, then **Open the sample**.

To use your own data, prepare a file with these columns and leave `served` empty for the days to plan. Two years of history works best.

| date | kitchen | planned | served |
|---|---|---|---|
| 2026-01-28 | North School | 180 | 168 |
| 2026-02-02 | North School | 180 | |

### Reproducing the results

```bash
npm test             # engine and file import, including checks against using future data
npm run backtest     # the full replay, about a minute
npm run experiments  # the simpler rules and the shared reserve; run it after the backtest
```

Results for every school year are in [`data/results/backtest.json`](data/results/backtest.json).

## Project structure

```
app/          pages: the home page and the planning tool
components/   charts and controls
engine/       forecasting, ordering policy, file import
scripts/      the replay and the experiments
data/         source data and results
test/         tests
```

The engine is plain TypeScript with no machine learning library. The model is in [`engine/gbdt.ts`](engine/gbdt.ts), and the rule that picks a level is in [`engine/policy.ts`](engine/policy.ts). The app uses Next.js, React and Tailwind CSS, and trains in Web Workers.

## Notes on the data

- Days with a strike notice are left out of both learning and results.
- The city renumbered its schools on 1 September 2016, and the earliest files have no numbers at all. Schools are followed through the change by name.
- A count more than four times a kitchen's usual size is treated as a typing error. There are 44 among 128,094 records.

## Sources

- [Meals planned and eaten per canteen](https://data.nantesmetropole.fr/explore/dataset/244400404_nombre-convives-jour-cantine-nantes-2011/) and strike dates: Ville de Nantes / Nantes Métropole, Licence Ouverte
- Surplus and cost per meal: Nantes Métropole project report, 2020, CC BY-SA
- [School calendar](https://data.education.gouv.fr/explore/dataset/fr-en-calendrier-scolaire/): French Ministry of Education

Ladle is an independent project and is not affiliated with the city or the ministry.

## License

[MIT](LICENSE)
