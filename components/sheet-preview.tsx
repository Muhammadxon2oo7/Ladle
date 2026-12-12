const ROWS = [
  ["28 Jan", "North School", "180", "168"],
  ["28 Jan", "River School", "95", "97"],
  ["2 Feb", "North School", "180", ""],
  ["2 Feb", "River School", "95", ""],
];

/** What Ladle needs, shown as the file itself. The empty cells are the days to plan. */
export function SheetPreview() {
  return (
    <table className="small w-full overflow-hidden rounded-2xl bg-page text-left tabular-nums outline outline-line">
      <caption className="sr-only">An example file. The days to plan have no meals served yet.</caption>
      <thead>
        <tr className="text-soft">
          {["date", "kitchen", "planned", "served"].map((name, i) => (
            <th key={name} scope="col" className={`px-3 py-2.5 font-medium sm:px-4 ${i > 1 ? "text-right" : ""}`}>{name}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {ROWS.map(([date, kitchen, planned, served]) => (
          <tr key={date + kitchen} className="border-t border-line">
            <td className="whitespace-nowrap px-3 py-2.5 sm:px-4">{date}</td>
            <td className="px-3 py-2.5 sm:px-4">{kitchen}</td>
            <td className="px-3 py-2.5 text-right sm:px-4">{planned}</td>
            <td className={`px-3 py-2.5 text-right sm:px-4 ${served ? "" : "bg-ladle-wash"}`}>{served || <span className="sr-only">empty</span>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
