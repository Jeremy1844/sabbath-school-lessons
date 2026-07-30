const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const test = require("node:test")

const repositoryRoot = path.resolve(__dirname, "..")
const workflowDirectory = path.join(
    repositoryRoot,
    ".github",
    "workflows",
)
const actionFiles = [
    ...fs.readdirSync(workflowDirectory)
        .filter(name => name.endsWith(".yml"))
        .map(name => path.join(workflowDirectory, name)),
    path.join(repositoryRoot, ".github", "actions", "setup-node", "action.yml"),
]
const reviewedActions = new Map([
    ["actions/checkout", "11d5960a326750d5838078e36cf38b85af677262"],
    ["actions/setup-node", "49933ea5288caeca8642d1e84afbd3f7d6820020"],
    ["AnimMouse/setup-ffmpeg", "178e0b4a408f06ce40d896c3cd79f50fa6f8b0c3"],
    ["AnimMouse/setup-yt-dlp", "d9487585ee9793f15ccf6f3bcd326a95d0dac1b5"],
    ["actions-js/push", "968f4695ca558093eadb24ad83cc5891f47e0cdc"],
    ["FedericoCarboni/setup-ffmpeg", "36c6454b5a2348e7794ba2d82a21506605921e3d"],
    ["danieldeichfuss/get-status", "5b5cb39d1e6a58c7a234da7628bfe59c386fdfd4"],
    ["devmasx/merge-branch", "6ec8363d74aad4f1615d1234ae1908b4185c4313"],
])

function workflowSource(name) {
    return fs.readFileSync(path.join(workflowDirectory, name), "utf8")
}

function runScripts(source) {
    const lines = source.split(/\r?\n/)
    const scripts = []

    for (let index = 0; index < lines.length; index += 1) {
        const match = lines[index].match(/^(\s*)(-\s+)?run:\s*(.*)$/)
        if (!match) {
            continue
        }

        const indentation = match[1].length + (match[2] ? 2 : 0)
        const firstLine = match[3]
        if (firstLine !== "|" && firstLine !== ">") {
            scripts.push(firstLine)
            continue
        }

        const block = []
        for (index += 1; index < lines.length; index += 1) {
            const line = lines[index]
            const lineIndentation = line.match(/^\s*/)[0].length
            if (line.trim() && lineIndentation <= indentation) {
                index -= 1
                break
            }
            block.push(line)
        }
        scripts.push(block.join("\n"))
    }

    return scripts
}

test("every external action is an explicitly reviewed immutable commit", () => {
    const seen = new Set()

    for (const file of actionFiles) {
        const source = fs.readFileSync(file, "utf8")
        for (const match of source.matchAll(/^\s*-?\s*uses:\s*([^\s#]+).*$/gm)) {
            const value = match[1]
            if (value.startsWith("./")) {
                continue
            }

            const separator = value.lastIndexOf("@")
            assert.notEqual(separator, -1, `${file}: action ref is absent`)
            const action = value.slice(0, separator)
            const ref = value.slice(separator + 1)
            assert.equal(
                reviewedActions.get(action),
                ref,
                `${file}: unreviewed action ${value}`,
            )
            assert.match(ref, /^[0-9a-f]{40}$/)
            seen.add(action)
        }
    }

    assert.deepEqual(seen, new Set(reviewedActions.keys()))
})

test("workflows default the GitHub token to read-only contents", () => {
    for (const name of fs.readdirSync(workflowDirectory)) {
        if (!name.endsWith(".yml")) {
            continue
        }
        assert.match(
            workflowSource(name),
            /^permissions:\r?\n\s{2}contents:\s*read\s*$/m,
            name,
        )
    }

    assert.match(
        workflowSource("content-contribution.yml"),
        /^\s{4}permissions:\r?\n\s{6}contents:\s*read\r?\n\s{6}repository-projects:\s*write\s*$/m,
    )
})

test("checkout credentials are removed before repository code executes", () => {
    const checkout = reviewedActions.get("actions/checkout")

    for (const name of fs.readdirSync(workflowDirectory)) {
        if (!name.endsWith(".yml")) {
            continue
        }
        const source = workflowSource(name)
        const checkouts = [...source.matchAll(new RegExp(
            `^(\\s*)- uses: actions/checkout@${checkout}.*$`,
            "gm",
        ))]
        for (const match of checkouts) {
            const following = source.slice(match.index + match[0].length)
                .split(/\r?\n/)
                .slice(0, 8)
                .join("\n")
            assert.match(
                following,
                /^\s+persist-credentials:\s*false\s*$/m,
                `${name}: checkout token remains persisted`,
            )
        }
    }
})

test("pull-request verification has no secret-bearing execution path", () => {
    const source = workflowSource("content-verification.yml")

    assert.match(source, /^on:\s*\[pull_request\]\s*$/m)
    assert.doesNotMatch(source, /\bsecrets\./)
    assert.match(source, /group:\s*lessons-pr-\$\{\{ github\.event\.pull_request\.number \}\}/)
    assert.match(source, /cancel-in-progress:\s*true/)
})

test("workflow shell scripts do not interpolate secrets as source code", () => {
    for (const name of fs.readdirSync(workflowDirectory)) {
        if (!name.endsWith(".yml")) {
            continue
        }
        for (const script of runScripts(workflowSource(name))) {
            assert.doesNotMatch(
                script,
                /\$\{\{\s*secrets\./,
                `${name}: secret is embedded in a run script`,
            )
            assert.doesNotMatch(
                script,
                /steps\.changed-files\.outputs\.all_changed_files/,
                `${name}: changed filename is embedded in a run script`,
            )
        }
    }
})

test("deploy workflows serialize each environment and reject unknown refs", () => {
    for (const name of [
        "deploy-audio.yml",
        "deploy-pdf.yml",
        "deploy-video.yml",
        "deploy.yml",
    ]) {
        const source = workflowSource(name)
        assert.match(
            source,
            /group:\s*lessons-deployment-\$\{\{ github\.ref_name \}\}/,
            name,
        )
        assert.match(source, /cancel-in-progress:\s*false/, name)
        assert.match(
            source,
            /github\.ref_name == 'stage'.*github\.ref_name == 'master'/,
            name,
        )
    }
})

test("state-mutating maintenance workflows cannot overlap", () => {
    for (const name of [
        "aggregate-audio.yml",
        "download-video.yml",
        "sync-stage-into-master.yml",
    ]) {
        const source = workflowSource(name)
        assert.match(source, /group:\s*lessons-stage-writer/, name)
        assert.match(source, /cancel-in-progress:\s*false/, name)
    }

    const contribution = workflowSource("content-contribution.yml")
    assert.match(contribution, /group:\s*lessons-content-contribution/)
    assert.match(contribution, /cancel-in-progress:\s*false/)
})

test("the compromised changed-files release line is not executable", () => {
    const source = workflowSource("deploy.yml")

    assert.doesNotMatch(source, /tj-actions\/changed-files/)
    assert.doesNotMatch(source, /all_changed_files/)
})
