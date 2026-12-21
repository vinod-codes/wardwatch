// WardWatch — ward-to-department routing data.
//
// Ward names are real Bengaluru ward names from the public BBMP ward list
// (the pre-GBA 198-ward list). This mapping covers a SUBSET of wards only —
// 18 of the old 198 BBMP wards — chosen to span all five zones of the city.
// It is a demo routing table, not an official BBMP/GBA directory, and the
// ward structure itself changed when BBMP was replaced by the Greater
// Bengaluru Authority (five city corporations) in September 2025.
// Department names are the commonly known civic departments for each
// category (Roads, Solid Waste Management, Street Lighting, BWSSB water
// supply, Storm Water Drains). No live BBMP/GBA data is used anywhere.

const CATEGORIES = ["pothole", "garbage", "streetlight", "water-leak", "drainage"];

const CATEGORY_LABELS = {
  "pothole": "Pothole / Damaged Road",
  "garbage": "Garbage / Solid Waste",
  "streetlight": "Streetlight Not Working",
  "water-leak": "Water Leak / Burst Pipe",
  "drainage": "Blocked Drain / Sewage",
};

// Base department per category. The ward's zone office is appended at
// routing time, so the final routing reads e.g.
// "Solid Waste Management — East Zone Office".
const DEPARTMENT_BY_CATEGORY = {
  "pothole": "Roads & Infrastructure",
  "garbage": "Solid Waste Management",
  "streetlight": "Electrical / Street Lighting",
  "water-leak": "BWSSB — Water Supply",
  "drainage": "Storm Water Drains & UGD",
};

// ward: { name, number (old BBMP ward number), zone, corporation (GBA),
//         areas: [neighbourhoods inside the ward] }
const WARDS = [
  { name: "Shivajinagar", number: 92, zone: "East", corporation: "Bengaluru Central", areas: ["Shivajinagar", "Commercial Street", "Tasker Town", "Cockburn Road"] },
  { name: "Vasanth Nagar", number: 93, zone: "East", corporation: "Bengaluru Central", areas: ["Vasanth Nagar", "Millers Road", "Cunningham Road", "High Grounds"] },
  { name: "Gandhinagar", number: 94, zone: "West", corporation: "Bengaluru Central", areas: ["Gandhinagar", "Majestic", "Seshadripuram", "Race Course Road"] },
  { name: "Chickpet", number: 109, zone: "West", corporation: "Bengaluru Central", areas: ["Chickpet", "Avenue Road", "BVK Iyengar Road", "Cubbonpet"] },
  { name: "Jayamahal", number: 63, zone: "East", corporation: "Bengaluru Central", areas: ["Jayamahal", "Nandidurga Road", "Benson Town", "Cockburn Road"] },
  { name: "Sampangiramnagar", number: 110, zone: "East", corporation: "Bengaluru Central", areas: ["Sampangiramnagar", "Richmond Town", "Langford Road", "Neelasandra"] },
  { name: "Domlur", number: 112, zone: "East", corporation: "Bengaluru Central", areas: ["Domlur", "Domlur Layout", "Old Airport Road", "Challaghatta"] },
  { name: "Ulsoor", number: 90, zone: "East", corporation: "Bengaluru Central", areas: ["Ulsoor", "Ulsoor Lake", "Kensington Road", "Halasuru"] },
  { name: "Rajajinagar", number: 99, zone: "West", corporation: "Bengaluru West", areas: ["Rajajinagar", "Rajajinagar 2nd Block", "Rajajinagar 4th Block", "Industrial Town"] },
  { name: "Malleshwaram", number: 45, zone: "West", corporation: "Bengaluru West", areas: ["Malleshwaram", "8th Cross", "Sampige Road", "18th Cross"] },
  { name: "Koramangala", number: 151, zone: "South", corporation: "Bengaluru South", areas: ["Koramangala 1st Block", "Koramangala 4th Block", "Koramangala 5th Block", "80 Feet Road"] },
  { name: "HSR Layout", number: 174, zone: "South", corporation: "Bengaluru South", areas: ["HSR Layout Sector 1", "HSR Layout Sector 2", "HSR Layout Sector 7", "27th Main"] },
  { name: "Jayanagar", number: 153, zone: "South", corporation: "Bengaluru South", areas: ["Jayanagar 3rd Block", "Jayanagar 4th Block", "Jayanagar 9th Block", "South End Circle"] },
  { name: "Hebbal", number: 21, zone: "North", corporation: "Bengaluru North", areas: ["Hebbal", "Hebbal Flyover", "Bellary Road", "Ganganagar"] },
  { name: "Yelahanka Satellite Town", number: 5, zone: "North", corporation: "Bengaluru North", areas: ["Yelahanka Satellite Town", "Yelahanka New Town", "Doddaballapur Road", "Allalasandra"] },
  { name: "Whitefield", number: 84, zone: "Mahadevapura", corporation: "Bengaluru East", areas: ["Whitefield", "ITPL Main Road", "Varthur Road", "Kundalahalli"] },
  { name: "Sarjapur Road", number: 150, zone: "Mahadevapura", corporation: "Bengaluru East", areas: ["Sarjapur Road", "Bellandur", "Kasavanahalli", "Kaikondrahalli"] },
  { name: "Banashankari", number: 165, zone: "South", corporation: "Bengaluru South", areas: ["Banashankari 2nd Stage", "Banashankari 3rd Stage", "Padmanabhanagar", "Kanakapura Road"] },
];

const STATUSES = ["reported", "acknowledged", "in-progress", "resolved"];
const STATUS_LABELS = {
  "reported": "Reported",
  "acknowledged": "Acknowledged",
  "in-progress": "In Progress",
  "resolved": "Resolved",
};

// Route a report to its responsible department.
// The department comes from the category; the ward supplies the zone
// office that actually owns the work on the ground.
function routeIssue(wardName, category) {
  // Match the way the issue filters do: ignore letter case and stray
  // spaces, so " koramangala " / "POTHOLE" routes instead of failing
  // as an unknown ward or category.
  const ward = findWard(wardName);
  if (!ward) return null;
  const cleanCategory = String(category || "").trim().toLowerCase();
  const dept = DEPARTMENT_BY_CATEGORY[cleanCategory];
  if (!dept) return null;
  return {
    ward: ward.name,
    category: cleanCategory,
    wardNumber: ward.number,
    zone: ward.zone,
    corporation: ward.corporation,
    department: dept,
    routedTo: `${dept} — ${ward.zone} Zone Office`,
  };
}

function findWard(name) {
  const clean = String(name || "").trim().toLowerCase();
  return WARDS.find((w) => w.name.toLowerCase() === clean) || null;
}

module.exports = { CATEGORIES, CATEGORY_LABELS, DEPARTMENT_BY_CATEGORY, WARDS, STATUSES, STATUS_LABELS, routeIssue, findWard };
