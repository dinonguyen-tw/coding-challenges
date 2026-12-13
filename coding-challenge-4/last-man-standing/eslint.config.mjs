import tseslint from "typescript-eslint";

// Rules R1/R2 from AGENTS.md are also enforced here: no system clock in src/.
const noClock = [
  { selector: "MemberExpression[object.name='Date'][property.name='now']", message: "R2: never read the system clock. The order date decides the rules." },
  { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: "R2: never read the system clock. The order date decides the rules." },
  { selector: "MemberExpression[object.name='performance'][property.name='now']", message: "R2: never read the system clock." },
];

export default tseslint.config(
  { ignores: ["**/dist/**", "node_modules/**"] },
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.ts", "address-llm/src/**/*.ts"],
    rules: {
      "no-restricted-syntax": ["error", ...noClock],
      "no-console": "error",
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
);
