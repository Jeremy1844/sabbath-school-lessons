"use strict"

const marked = require("marked")
const yaml = require("js-yaml")

const markedPackage = require("marked/package.json")

function backportMarkedSecurityFixes() {
    if (markedPackage.version !== "0.8.2") {
        throw new Error(
            `Unsupported legacy marked version: ${markedPackage.version}`,
        )
    }

    // These are the grammar changes from markedjs/marked@c4a3ccd344b6929a,
    // retaining the compiler's 0.8 output while covering both known ReDoS
    // advisories against this exact release.
    const safeLabel = String.raw`(?!\s*\])(?:\\.|[^\[\]\\])+`
    const title = marked.Lexer.rules._title.source
    const definition = new RegExp(
        String.raw`^ {0,3}\[(${safeLabel})\]: *(?:\n *)?`
        + String.raw`<?([^\s>]+)>?(?:(?: +(?:\n *)?| *\n *)`
        + `(${title}))? *(?:\\n+|$)`,
    )

    marked.Lexer.rules._label = new RegExp(safeLabel)
    marked.Lexer.rules.def = definition
    for (const flavor of ["normal", "gfm"]) {
        marked.Lexer.rules[flavor].def = definition
    }

    const label = marked.InlineLexer.rules._label.source
    const referenceLink = new RegExp(
        String.raw`^!?\[(${label})\]\[(${safeLabel})\]`,
    )
    const noLink = new RegExp(
        String.raw`^!?\[(${safeLabel})\](?:\[\])?`,
    )

    marked.InlineLexer.rules.reflink = referenceLink
    marked.InlineLexer.rules.nolink = noLink
    for (const flavor of ["normal", "gfm", "breaks"]) {
        marked.InlineLexer.rules[flavor].reflink = referenceLink
        marked.InlineLexer.rules[flavor].nolink = noLink
    }
}

backportMarkedSecurityFixes()

function splitInput(source) {
    if (source.slice(0, 3) !== "---") {
        return null
    }

    const matcher = /\n(\.{3}|-{3})/g
    const metadataEnd = matcher.exec(source)

    return metadataEnd && [
        source.slice(0, metadataEnd.index),
        source.slice(matcher.lastIndex),
    ]
}

function metaMarked(source, options, callback) {
    if (Object.prototype.toString.call(source) !== "[object String]") {
        throw new TypeError("First parameter must be a string.")
    }

    const sections = splitInput(source)
    const markdown = sections ? sections[1] : source

    return {
        meta: sections ? yaml.load(sections[0]) : null,
        html: marked(markdown, options, callback),
        markdown,
    }
}

metaMarked.noMeta = marked

module.exports = metaMarked
