import assert from "node:assert/strict"
import { register } from "node:module"
import { test } from "node:test"
import { render } from "preact-render-to-string"
import { FullSlug } from "../util/path"

// Infobox.tsx imports its stylesheet, which Node cannot load. Stub every
// .scss import as an empty string so the component itself can be rendered.
register(
  "data:text/javascript," +
    encodeURIComponent(
      `export async function load(url, context, next) {
        if (url.endsWith(".scss")) {
          return { format: "module", source: "export default ''", shortCircuit: true }
        }
        return next(url, context)
      }`,
    ),
)

const renderInfobox = async (frontmatter: Record<string, unknown>, allSlugs: string[]) => {
  const { default: InfoboxConstructor } = await import("./Infobox")
  const Infobox = InfoboxConstructor()
  const props = {
    fileData: { slug: "locations/convent" as FullSlug, frontmatter },
    displayClass: undefined,
    ctx: { allSlugs: allSlugs as FullSlug[] },
  } as any
  return render(<Infobox {...props} />)
}

test("caption wikilink to a public page renders as a link, not raw text", async () => {
  const html = await renderInfobox(
    {
      title: "Convent",
      image: "convent.png",
      image_caption: "Saint [[trefan|Trefan]]'s Lorekeeper",
    },
    ["locations/convent", "trefan"],
  )
  assert.doesNotMatch(html, /\[\[/)
  assert.match(html, /<a href="[^"]*trefan" class="internal">Trefan<\/a>/)
  assert.match(html, /Saint <a /)
  assert.match(html, /<\/a>(&#39;|')s Lorekeeper/)
})

test("caption wikilink to a page not on the site degrades to its display text", async () => {
  const html = await renderInfobox(
    {
      title: "Convent",
      image: "convent.png",
      image_caption: "Saint [[trefan|Trefan]]'s Lorekeeper",
    },
    ["locations/convent"],
  )
  assert.doesNotMatch(html, /\[\[/)
  assert.doesNotMatch(html, /<a /)
  assert.match(html, /Saint Trefan(&#39;|')s Lorekeeper/)
})

test("plain caption renders unchanged", async () => {
  const html = await renderInfobox(
    { title: "Convent", image: "convent.png", image_caption: "the north gate" },
    ["locations/convent"],
  )
  assert.match(html, /<figcaption class="infobox-caption">the north gate<\/figcaption>/)
})
