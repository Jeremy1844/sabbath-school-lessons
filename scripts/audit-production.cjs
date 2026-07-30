"use strict"

const fs = require("node:fs")
const path = require("node:path")
const { spawnSync } = require("node:child_process")

const repositoryRoot = path.resolve(__dirname, "..")
const markedAdvisories = new Set([
    "https://github.com/advisories/GHSA-5v2h-r2cx-5xgj",
    "https://github.com/advisories/GHSA-rrrm-qjm4-v8hf",
])

function evaluateAudit(report, lock) {
    const violations = []
    const vulnerabilities = report.vulnerabilities || {}

    for (const [name, vulnerability] of Object.entries(vulnerabilities)) {
        if (name !== "marked") {
            violations.push(`unreviewed vulnerable package: ${name}`)
            continue
        }

        const locked = lock.packages?.["node_modules/marked"]
        if (locked?.version !== "0.8.2") {
            violations.push("the marked exception requires exactly 0.8.2")
        }
        if (vulnerability.isDirect !== true) {
            violations.push("the marked exception must remain a direct dependency")
        }
        if (
            !Array.isArray(vulnerability.nodes)
            || vulnerability.nodes.length !== 1
            || vulnerability.nodes[0] !== "node_modules/marked"
        ) {
            violations.push("the marked exception reached an unexpected path")
        }

        const seen = new Set()
        for (const via of vulnerability.via || []) {
            if (
                typeof via !== "object"
                || !markedAdvisories.has(via.url)
            ) {
                violations.push("marked has an unreviewed advisory")
                continue
            }
            seen.add(via.url)
        }
        if (seen.size !== markedAdvisories.size) {
            violations.push("the marked advisory set changed")
        }
    }

    return violations
}

function main() {
    const npmCli = process.env.npm_execpath
    if (!npmCli) {
        throw new Error("npm_execpath is required to run the production audit")
    }

    const result = spawnSync(
        process.execPath,
        [
            npmCli,
            "audit",
            "--package-lock-only",
            "--omit=optional",
            "--json",
        ],
        {
            cwd: repositoryRoot,
            encoding: "utf8",
            env: process.env,
            maxBuffer: 16 * 1024 * 1024,
        },
    )
    if (result.error) {
        throw result.error
    }

    let report
    try {
        report = JSON.parse(result.stdout.replace(/^\uFEFF/, ""))
    } catch (error) {
        throw new Error(
            `npm audit did not return valid JSON (exit ${result.status})`,
            { cause: error },
        )
    }

    const lock = JSON.parse(fs.readFileSync(
        path.join(repositoryRoot, "package-lock.json"),
        "utf8",
    ))
    const violations = evaluateAudit(report, lock)
    if (violations.length > 0) {
        for (const violation of violations) {
            process.stderr.write(`audit policy: ${violation}\n`)
        }
        process.exitCode = 1
        return
    }

    const count = Object.keys(report.vulnerabilities || {}).length
    if (count === 0) {
        process.stdout.write("Production dependency audit is clean.\n")
    } else {
        process.stdout.write(
            "Production dependency audit contains only the two "
            + "marked@0.8.2 advisories covered by the tested upstream "
            + "regex backport.\n",
        )
    }
}

if (require.main === module) {
    main()
}

module.exports = {
    evaluateAudit,
    markedAdvisories,
}
