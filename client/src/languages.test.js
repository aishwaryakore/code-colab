import CodeMirror from "codemirror";
import { LANGUAGES, getLanguage } from "./languages";

test("the editor can color every language in the list", () => {
    LANGUAGES.forEach(({ name, mode }) => {
        expect([name, CodeMirror.getMode({}, mode).name]).not.toEqual([name, "null"]);
    });
});

test("a room without a known language uses JavaScript", () => {
    expect(getLanguage(undefined).id).toBe("javascript");
    expect(getLanguage("made-up").id).toBe("javascript");
});
