import { geocode, nearbyBusinesses, competitorsFromPlaces } from "../src/research/collectors/osm";

async function main() {
  const t0 = Date.now();
  const loc = (await geocode("University Dental Center, Ghent, Belgium")) ?? (await new Promise((r) => setTimeout(r, 1100)).then(() => geocode("Ghent, Belgium")));
  console.log("geocode:", loc?.displayName);
  if (loc) {
    const places = await nearbyBusinesses(loc.lat, loc.lon, "Dental clinic", { limit: 30 });
    console.log("nearby:", places.length);
    console.log("competitors:", JSON.stringify(competitorsFromPlaces(places, "Oltrian").slice(0, 3), null, 1).slice(0, 700));
  }
  console.log("elapsed", Date.now() - t0, "ms");
}

void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
