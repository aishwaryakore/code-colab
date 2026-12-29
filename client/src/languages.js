import "codemirror/addon/mode/simple"; // needed by the Rust mode
import "codemirror/mode/clike/clike"; // C, C++, Java and Kotlin
import "codemirror/mode/go/go";
import "codemirror/mode/javascript/javascript"; // and TypeScript
import "codemirror/mode/perl/perl";
import "codemirror/mode/php/php";
import "codemirror/mode/python/python";
import "codemirror/mode/r/r";
import "codemirror/mode/ruby/ruby";
import "codemirror/mode/rust/rust";
import "codemirror/mode/swift/swift";

// id: what we send to the server. mode: how the editor colors the code.
export const LANGUAGES = [
    { id: "javascript", name: "JavaScript", mode: "text/javascript" },
    { id: "python", name: "Python", mode: "text/x-python" },
    { id: "cpp", name: "C++", mode: "text/x-c++src" },
    { id: "c", name: "C", mode: "text/x-csrc" },
    { id: "java", name: "Java", mode: "text/x-java" },
    { id: "go", name: "Go", mode: "text/x-go" },
    { id: "rust", name: "Rust", mode: "text/x-rustsrc" },
    { id: "ruby", name: "Ruby", mode: "text/x-ruby" },
    { id: "php", name: "PHP", mode: "application/x-httpd-php" },
    { id: "swift", name: "Swift", mode: "text/x-swift" },
    { id: "typescript", name: "TypeScript", mode: "text/typescript" },
    { id: "kotlin", name: "Kotlin", mode: "text/x-kotlin" },
    { id: "r", name: "R", mode: "text/x-rsrc" },
    { id: "perl", name: "Perl", mode: "text/x-perl" },
];

// Rooms start with the first language until someone picks another
export const getLanguage = (id) =>
    LANGUAGES.find((language) => language.id === id) || LANGUAGES[0];
