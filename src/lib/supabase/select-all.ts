// Match [api].max_rows in supabase/config.toml.
const PAGE_SIZE = 1000;
const MAX_ROWS = 50 * PAGE_SIZE;
const MAX_CONCURRENT_PAGES = 4;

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

  const first = await startPage(query, 0);
  if (first.error) return first;
  const rows: Row[] = [...first.data];
  if (first.data.length < PAGE_SIZE) return { data: rows, error: null };

  // Read the remaining pages in batches of 1, 2, 4, 4, ... so a small table
  // wastes at most one empty request and a large one needs few round trips.
  let next = PAGE_SIZE;
  let batchSize = 1;
  while (next < MAX_ROWS) {
    const starts: number[] = [];
    for (let i = 0; i < batchSize && next < MAX_ROWS; i += 1, next += PAGE_SIZE) {
      starts.push(next);
    }
    const pages = await Promise.all(starts.map((from) => startPage(query, from)));
    for (const page of pages) {
      if (page.error) return page;
      rows.push(...page.data);
      if (page.data.length < PAGE_SIZE) return { data: rows, error: null };
    }
    batchSize = Math.min(MAX_CONCURRENT_PAGES, batchSize * 2);
  }

  // Probe a single row at the cap so a result of exactly MAX_ROWS still succeeds.
  const probe = await query.range(MAX_ROWS, MAX_ROWS);
  if (probe.error) return probe;
  if (probe.data.length > 0) {
    return { data: null, error: new Error(`Select exceeded the ${MAX_ROWS}-row limit.`) };
  }
  return { data: rows, error: null };
}

/**
 * PostgREST builders mutate their URL in `range()` and read it when `then()`
 * runs. Start each request right away so the next page's `range()` cannot
 * overwrite this page's offset before the request is sent.
 */
function startPage<Row>(query: PagedSelect<Row>, from: number) {
  const page = query.range(from, from + PAGE_SIZE - 1);
  return new Promise<SelectResult<Row>>((resolve, reject) => {
    page.then(resolve, reject);
  });
}
