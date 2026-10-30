export type AgeBand = "all" | "3-5" | "6-9" | "10-13";
export type SpecificAge = "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "11" | "12" | "13";
export type AgeFilter = AgeBand | SpecificAge;
export type Subject = "Maths" | "Geography" | "Science" | "History" | "Art" | "Bible" | "Music";

export type LessonExample = {
  slug: string;
  title: string;
  subject: Subject;
  ageMin: number;
  ageMax: number;
  minutes: number;
  pages: 1 | 2;
  theme: "shapes" | "world" | "nature" | "numbers" | "map" | "fractions";
  description: string;
  objective: string;
  materials: string;
  activity: string;
};
