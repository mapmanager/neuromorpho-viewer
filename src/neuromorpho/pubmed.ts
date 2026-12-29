/** Look up a paper at PubMed, because NeuroMorpho.Org lists the publications of only some papers. */

/** Who wrote a paper and when, such as "Staiger et al., 2016", with its title. */
export type Citation = { reference: string; title: string };

/** The parts of PubMed's summary of a paper that a citation needs. */
type PubMedSummary = {
  title?: string;
  /** Starts with the year, such as "2020 May 28". */
  pubdate?: string;
  authors?: { name: string; authtype: string }[];
};

/** Turn PubMed's summary into a citation, or null when the title, year or authors are missing. */
export function citationFrom({ title, pubdate, authors }: PubMedSummary): Citation | null {
  const year = pubdate?.match(/^\d{4}/)?.[0];
  if (!title || !year || !authors?.length) return null;
  // People are listed as "Staiger JF", and may have a suffix as in "Smith AB Jr". Groups have only a name.
  const names = authors.map(({ name, authtype }) =>
    authtype === "Author" ? name.replace(/ \p{Lu}{1,4}( (Jr|Sr|\d\w\w))?$/u, "") : name);
  const who = names.length > 2 ? `${names[0]} et al.` : names.join(" and ");
  return { reference: `${who}, ${year}`, title: title.replace(/\.$/, "") };
}

/** Ask PubMed about one paper. Sends only the PMID. */
export async function fetchCitation(pmid: string): Promise<Citation | null> {
  const query = new URLSearchParams({ db: "pubmed", id: pmid, retmode: "json" });
  const response = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?${query}`);
  if (!response.ok) throw new Error(`PubMed lookup failed: HTTP ${response.status}`);
  const { result } = await response.json() as { result?: Record<string, PubMedSummary> };
  return citationFrom(result?.[pmid] ?? {});
}
