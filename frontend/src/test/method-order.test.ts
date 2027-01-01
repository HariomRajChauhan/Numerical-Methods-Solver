import { describe, expect, it } from "vitest";

import { FLOWCHARTS } from "../content/flowcharts";
import { coursePlace } from "../content/methodOrder";
import { selectChapterMethods } from "../store/catalog";
import type { MethodMeta } from "../types/api";

describe("order of the methods", () => {
  it("gives every method its own place", () => {
    const ids = Object.keys(FLOWCHARTS);
    const last = coursePlace("not_a_method");
    expect(ids.filter((id) => coursePlace(id) === last)).toEqual([]);
    expect(new Set(ids.map(coursePlace)).size).toBe(ids.length);
    expect(last).toBe(ids.length);
  });

  it("follows the course and puts an unknown method last", () => {
    const method = (id: string) =>
      ({ id, name: id, chapter: "ch1_nonlinear", status: "available" }) as MethodMeta;
    const methods = ["a_new_method", "secant", "bisection", "newton_raphson"].map(method);
    expect(selectChapterMethods(methods, "ch1_nonlinear").map(({ id }) => id)).toEqual([
      "bisection",
      "secant",
      "newton_raphson",
      "a_new_method",
    ]);
  });
});
