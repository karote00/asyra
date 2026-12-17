import { createHash } from 'node:crypto'
import fs from 'node:fs'

// A command can classify many owners and revisions. Keep only syntax facts,
// never resolution, filesystem existence, affected paths or test outcomes.
const syntaxByFile = new Map()

export function readImports(ts, file, erasesTypes, tree) {
  const text = tree?.text ?? fs.readFileSync(file, 'utf8')
  const digest = createHash('sha256').update(text).digest('hex')
  const saved = syntaxByFile.get(file)

  if (saved?.digest === digest && saved.erasesTypes === erasesTypes) {
    return { ...saved, reused: true }
  }

  const source =
    tree ?? ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false)
  let uncertain = source.parseDiagnostics.length > 0
  const specifiers = []
  const expressions = []

  const add = (name, typeOnly = false) =>
    specifiers.push([name, Boolean(typeOnly)])

  const visit = (node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier
    ) {
      if (ts.isStringLiteralLike(node.moduleSpecifier)) {
        add(
          node.moduleSpecifier.text,
          ts.isImportDeclaration(node)
            ? node.importClause?.isTypeOnly ||
                (erasesTypes &&
                  !node.importClause?.name &&
                  node.importClause?.namedBindings &&
                  ts.isNamedImports(node.importClause.namedBindings) &&
                  node.importClause.namedBindings.elements.length > 0 &&
                  node.importClause.namedBindings.elements.every(
                    (entry) => entry.isTypeOnly
                  ))
            : node.isTypeOnly ||
                (erasesTypes &&
                  node.exportClause &&
                  ts.isNamedExports(node.exportClause) &&
                  node.exportClause.elements.length > 0 &&
                  node.exportClause.elements.every((entry) => entry.isTypeOnly))
        )
      } else {
        uncertain = true
      }
    }

    if (ts.isImportTypeNode(node)) {
      if (
        ts.isLiteralTypeNode(node.argument) &&
        ts.isStringLiteralLike(node.argument.literal)
      ) {
        add(node.argument.literal.text, true)
      } else {
        uncertain = true
      }
    }

    if (ts.isImportEqualsDeclaration(node)) {
      const expression = node.moduleReference.expression

      if (expression && ts.isStringLiteralLike(expression)) {
        add(expression.text, node.isTypeOnly)
      } else {
        uncertain = true
      }
    }

    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        node.expression.getText(source) === 'require')
    ) {
      if (
        node.arguments.length >= 1 &&
        ts.isStringLiteralLike(node.arguments[0])
      ) {
        add(node.arguments[0].text)
      } else {
        expressions.push(
          node.arguments[0]?.getText(source) ?? node.getText(source)
        )
        uncertain = true
      }
    }

    if (
      ts.isCallExpression(node) &&
      node.expression.getText(source).startsWith('import.meta.glob')
    ) {
      expressions.push(node.getText(source))
      uncertain = true
    }

    ts.forEachChild(node, visit)
  }

  visit(source)
  const parsed = { digest, erasesTypes, uncertain, specifiers, expressions }

  if (syntaxByFile.size >= 4096 && !syntaxByFile.has(file)) {
    syntaxByFile.delete(syntaxByFile.keys().next().value)
  }

  syntaxByFile.set(file, parsed)

  return parsed
}
