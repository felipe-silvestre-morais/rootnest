import type { LessonExample } from "./types";

// Presentation fixtures only. Published, reviewed catalogue data arrives in Spec 11.
export const lessonExamples: readonly LessonExample[] = [
  {
    slug: "a-little-shape-hunt", title: "A little shape hunt", subject: "Maths", ageMin: 3, ageMax: 5,
    minutes: 15, pages: 1, theme: "shapes",
    description: "Circles on the table. Squares by the door. Discover the shapes hiding all around you.",
    objective: "Notice and name circles, squares and triangles in everyday objects.",
    materials: "A few safe household objects and a clear space to explore together.",
    activity: "Start with a round plate. Trace its edge with your finger and say ‘circle’. Look for another circle together, then try a square and a triangle. Group your discoveries by shape. Your child can point, speak or move objects; no reading or writing is needed."
  },
  {
    slug: "land-water-and-you", title: "Land, water and you", subject: "Geography", ageMin: 3, ageMax: 5,
    minutes: 10, pages: 1, theme: "nature",
    description: "A playful first look at the places we walk, splash and explore.",
    objective: "Distinguish land from water using familiar places and simple pictures.",
    materials: "Paper, blue and green crayons, and your memories of a park or beach.",
    activity: "Talk about a place you have visited together. Was there land to walk on? Was there water? Draw a green patch of land and blue water beside it, then pretend to walk on land and paddle through water. Keep the activity conversational and playful."
  },
  {
    slug: "our-big-beautiful-world", title: "Our big, beautiful world", subject: "Geography", ageMin: 6, ageMax: 9,
    minutes: 20, pages: 2, theme: "world",
    description: "Meet the continents and oceans, and find your own little corner of the planet.",
    objective: "Recognise that maps represent Earth and locate land and oceans on a world map.",
    materials: "A trusted world map or globe, paper and coloured pencils.",
    activity: "Find a large ocean on your map, then a nearby continent. Compare their shapes on the map and globe if you have both. Find the continent where you live. Ask what a map can tell you and what you would like to discover next."
  },
  {
    slug: "patterns-everywhere", title: "Patterns everywhere", subject: "Maths", ageMin: 6, ageMax: 9,
    minutes: 15, pages: 2, theme: "numbers",
    description: "Spot the rule, predict what comes next and make a pattern of your own.",
    objective: "Describe a repeating pattern and use its rule to continue it.",
    materials: "Coloured pencils or two kinds of small, age-appropriate objects.",
    activity: "Make a red-blue-blue sequence three times. Ask your child to describe the repeating group and predict the next three colours. Swap roles: let your child invent a pattern for you to continue. Ask how they know their prediction fits."
  },
  {
    slug: "making-sense-of-fractions", title: "Making sense of fractions", subject: "Maths", ageMin: 10, ageMax: 13,
    minutes: 25, pages: 2, theme: "fractions",
    description: "Go beyond the numbers to see how different fractions can tell the same story.",
    objective: "Explain equivalent fractions using equal-sized wholes and visual models.",
    materials: "Three equal-sized strips of paper, a ruler and a pencil.",
    activity: "Fold one strip into halves, one into quarters and one into eighths. Compare one half with two quarters and four eighths. Ask why the pieces cover the same length. Write 1/2 = 2/4 = 4/8, then find another set of equivalent fractions and explain it."
  },
  {
    slug: "a-world-of-climates", title: "A world of climates", subject: "Geography", ageMin: 10, ageMax: 13,
    minutes: 25, pages: 2, theme: "map",
    description: "Explore why places feel so different, from rainy forests to dry deserts.",
    objective: "Distinguish short-term weather from long-term climate patterns.",
    materials: "A trusted atlas or climate map, paper and a pencil.",
    activity: "Describe today's weather where you live. Compare it with the typical seasonal conditions in your area. Choose two places from an atlas and compare their long-term rainfall and temperature patterns. Discuss why a single rainy day cannot tell you a place's climate."
  }
];
