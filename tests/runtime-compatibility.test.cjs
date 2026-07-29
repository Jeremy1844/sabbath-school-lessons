"use strict"

const assert = require("node:assert/strict")
const crypto = require("node:crypto")
const fs = require("node:fs")
const http = require("node:http")
const os = require("node:os")
const path = require("node:path")
const { performance } = require("node:perf_hooks")
const { spawnSync } = require("node:child_process")
const test = require("node:test")

const repositoryRoot = path.resolve(__dirname, "..")

test("the Markdown boundary preserves metadata and renderer contracts", () => {
    const metaMarked = require("../lib/meta-marked")
    for (const member of [
        "InlineLexer",
        "Lexer",
        "Parser",
        "Renderer",
        "parse",
        "setOptions",
    ]) {
        assert.equal(typeof metaMarked.noMeta[member], "function", member)
    }

    const renderer = new metaMarked.noMeta.Renderer()
    renderer.codespan = text => `<code data-audit="true">${text}</code>`
    const source = [
        "---",
        "title: Compatibility fixture",
        "tags:",
        "  - one",
        "  - two",
        "---",
        "",
        "# Heading",
        "",
        "Text **bold** and `code`.",
    ].join("\n")
    const parsed = metaMarked(source, { renderer })

    assert.deepEqual(parsed.meta, {
        title: "Compatibility fixture",
        tags: ["one", "two"],
    })
    assert.equal(parsed.markdown, "\n\n# Heading\n\nText **bold** and `code`.")
    assert.equal(
        parsed.html,
        "<h1 id=\"heading\">Heading</h1>\n"
        + "<p>Text <strong>bold</strong> and "
        + "<code data-audit=\"true\">code</code>.</p>\n",
    )
})

test("the Markdown boundary preserves legacy hard-break output", () => {
    const metaMarked = require("../lib/meta-marked")
    const source = [
        "**Label:**\\",
        "Value",
        "",
        "```md",
        "**Literal:**\\",
        "```",
    ].join("\n")
    const parsed = metaMarked(source)

    assert.equal(parsed.markdown, source)
    assert.equal(
        parsed.html,
        "<p><strong>Label:</strong><br>Value</p>\n"
        + "<pre><code class=\"language-md\">**Literal:**\\</code></pre>\n",
    )
})

test("the two backported Marked ReDoS cases remain bounded", {
    timeout: 5_000,
}, () => {
    const metaMarked = require("../lib/meta-marked")
    const cases = [
        {
            name: "definition",
            source: `[x]:${" ".repeat(1500)}x ${" ".repeat(1500)} x`,
            length: 3016,
            sha256: "b16063621b45ea11ee08480369db1d65"
                + "f162422651cacab2094061b98a724551",
        },
        {
            name: "reference",
            source: "[x]: x\n\n" + String.raw`\[\](`.repeat(30),
            length: 98,
            sha256: "eaa4f7a4795d9e862e5340aac2f2cf1"
                + "b3069045664047742cbf6173eb1aa1eb5",
        },
    ]

    for (const item of cases) {
        const started = performance.now()
        const output = metaMarked(item.source).html
        const elapsed = performance.now() - started

        assert.equal(output.length, item.length, item.name)
        assert.equal(
            crypto.createHash("sha256").update(output).digest("hex"),
            item.sha256,
            item.name,
        )
        assert.ok(elapsed < 500, `${item.name} took ${elapsed}ms`)
    }
})

test("the Firebase boundary preserves the deployed API shape", async () => {
    const firebase = require("../lib/firebase-admin")
    const app = firebase.initializeApp({
        projectId: "adventech-audit",
        databaseURL: "https://adventech-audit.firebaseio.com",
    })

    assert.equal(typeof firebase.credential.cert, "function")
    assert.equal(typeof firebase.credential.applicationDefault, "function")
    assert.equal(typeof firebase.credential.refreshToken, "function")
    assert.equal(typeof firebase.database().ref, "function")
    assert.equal(typeof firebase.database.enableLogging, "function")
    assert.equal(typeof firebase.database.ServerValue, "object")
    assert.equal(typeof firebase.app().delete, "function")
    assert.equal(firebase.SDK_VERSION, "12.7.0")
    assert.deepEqual(firebase.apps.map(item => item.name), ["[DEFAULT]"])
    assert.equal(app.name, "[DEFAULT]")
    assert.equal(firebase.app().options.projectId, "adventech-audit")

    await firebase.app().delete()
    assert.deepEqual(firebase.apps, [])
})

test("the HTTP, XML, and glob APIs retain the used contracts", async t => {
    const axios = require("axios")
    const { XMLParser } = require("fast-xml-parser")
    const glob = require("../lib/glob")
    const temporaryDirectory = fs.mkdtempSync(
        path.join(os.tmpdir(), "adv-2026-0072-"),
    )
    t.after(() => fs.rmSync(temporaryDirectory, {
        recursive: true,
        force: true,
    }))
    fs.writeFileSync(path.join(temporaryDirectory, "one.yml"), "one")
    fs.writeFileSync(path.join(temporaryDirectory, "two.txt"), "two")
    fs.mkdirSync(
        path.join(temporaryDirectory, "src", "en", "2026-03", "01"),
        { recursive: true },
    )
    fs.writeFileSync(
        path.join(
            temporaryDirectory,
            "src",
            "en",
            "2026-03",
            "01",
            "info.yml",
        ),
        "one",
    )

    const server = http.createServer((request, response) => {
        response.setHeader("content-type", "application/json")
        response.end(JSON.stringify({ method: request.method, ok: true }))
    })
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve))
    t.after(() => new Promise(resolve => server.close(resolve)))
    const address = server.address()
    const response = await axios.get(`http://127.0.0.1:${address.port}/fixture`)

    assert.deepEqual(response.data, { method: "GET", ok: true })
    assert.deepEqual(
        new XMLParser({ ignoreAttributes: false })
            .parse("<root id=\"r\"><item id=\"1\">value</item></root>"),
        {
            root: {
                "@_id": "r",
                item: {
                    "#text": "value",
                    "@_id": "1",
                },
            },
        },
    )
    assert.deepEqual(
        glob.sync("*.yml", { cwd: temporaryDirectory }),
        ["one.yml"],
    )
    assert.deepEqual(
        glob.sync("src/*/", { cwd: temporaryDirectory }),
        ["src/en/"],
    )
    assert.deepEqual(
        glob.sync(
            "src/en/2026-03/+(0|1|2|3|4|5|6|7|8|9)/info.yml",
            { cwd: temporaryDirectory },
        ),
        ["src/en/2026-03/01/info.yml"],
    )
})

test("the local Actions failure boundary escapes data and exits non-zero", () => {
    const adapterPath = path.join(repositoryRoot, "lib", "actions-core.js")
    const script = [
        `const core = require(${JSON.stringify(adapterPath)})`,
        "core.setFailed('line%1\\nline2')",
    ].join(";")
    const result = spawnSync(process.execPath, ["-e", script], {
        encoding: "utf8",
    })

    assert.equal(result.status, 1)
    assert.equal(result.stdout, "")
    assert.equal(result.stderr, "::error::line%251%0Aline2\n")
})
