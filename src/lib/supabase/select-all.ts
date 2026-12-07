// Match [api].max_rows in supabase/config.toml.
const PAGE_SIZE = 1000;
const MAX_ROWS = 50 * PAGE_SIZE;

type SelectResult<Row> =
  { data: Row[]; error: null } | { data: null; error: { message: string } };

type PagedSelect<Row> = {
  order(column: string, options: { ascending: boolean }): PagedSelect<Row>;
  range(from: number, to: number): PromiseLike<SelectResult<Row>>;
};

type SortColumn = { column: string; ascending?: boolean };

/** Read a filtered select in order. End the sort with a unique column. */
export async function selectAll<Row>(
  query: PagedSelect<Row>,
  order: readonly [SortColumn, ...SortColumn[]],
): Promise<SelectResult<Row>> {
  for (const { column, ascending = true } of order) {
    query = query.order(column, { ascending });
  }

  const rows: Row[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
    const page = await query.range(from, from + PAGE_SIZE - 1);
    if (page.error) return page;
    rows.push(...page.data);
    if (page.data.length < PAGE_SIZE) return { data: rows, error: null };
  }

  // Probe a single row at the cap so a result of exactly MAX_ROWS still succeeds.
  const probe = await query.range(MAX_ROWS, MAX_ROWS);
  if (probe.error) return probe;
  if (probe.data.length > 0) {
    return { data: null, error: new Error(`Select exceeded the ${MAX_ROWS}-row limit.`) };
  }
  return { data: rows, error: null };
}
