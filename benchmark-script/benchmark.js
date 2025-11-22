#!/usr/bin/env node

const http = require("http");
const { v4: uuidv4 } = require("uuid");

const BACKENDS = {
  rust: { port: 3001, name: "Rust" },
  "csharp-no-ef": { port: 3002, name: "C# (no EF Core)" },
  "csharp-ef": { port: 3003, name: "C# (EF Core)" },
  bun: { port: 3004, name: "Bun.js" },
};

const ITERATIONS = 1000000;
const REQUESTS_PER_TEST = 100;
const WARMUP_REQUESTS = 10; // Warm-up requests to discard
const DISCARD_FIRST = 5; // Discard first N results to account for cold starts

function makeRequest(port, path, method = "GET", body = null) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: "localhost",
      port: port,
      path: path,
      method: method,
      headers: {
        "Content-Type": "application/json",
      },
    };

    const req = http.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => {
        data += chunk;
      });
      res.on("end", () => {
        try {
          resolve({
            statusCode: res.statusCode,
            body: data ? JSON.parse(data) : null,
            headers: res.headers,
          });
        } catch (e) {
          resolve({ statusCode: res.statusCode, body: data, error: e.message });
        }
      });
    });

    req.on("error", reject);

    if (body) {
      req.write(JSON.stringify(body));
    }

    req.end();
  });
}

async function benchmarkCompute(backend) {
  const times = [];
  const errors = [];

  // Warm-up phase - discard results
  for (let i = 0; i < WARMUP_REQUESTS; i++) {
    try {
      await makeRequest(backend.port, "/compute", "POST", {
        iterations: ITERATIONS,
      });
    } catch (error) {
      // Ignore warm-up errors
    }
  }

  // Actual benchmark
  for (let i = 0; i < REQUESTS_PER_TEST + DISCARD_FIRST; i++) {
    try {
      const start = process.hrtime.bigint();
      const response = await makeRequest(backend.port, "/compute", "POST", {
        iterations: ITERATIONS,
      });
      const end = process.hrtime.bigint();

      if (response.statusCode === 200) {
        const elapsed = Number(end - start) / 1_000_000; // Convert to ms
        // Discard first N results to account for cold starts
        if (i >= DISCARD_FIRST) {
          times.push(elapsed);
        }
      } else {
        if (i >= DISCARD_FIRST) {
          errors.push(`Status ${response.statusCode}`);
        }
      }
    } catch (error) {
      if (i >= DISCARD_FIRST) {
        errors.push(error.message);
      }
    }
  }

  return { times, errors };
}

async function benchmarkInsert(backend) {
  const times = [];
  const errors = [];
  const timestamp = Date.now();
  const randomSuffix = Math.random().toString(36).substring(2, 8);
  const uuid = uuidv4();

  // Warm-up phase - discard results
  for (let i = 0; i < WARMUP_REQUESTS; i++) {
    try {
      await makeRequest(backend.port, "/users", "POST", {
        name: `Warmup User ${i}-${uuid}`,
        email: `warmup${timestamp}-${uuid}-${i}@example.com`,
      });
    } catch (error) {
      // Ignore warm-up errors
    }
  }

  // Actual benchmark
  for (let i = 0; i < REQUESTS_PER_TEST + DISCARD_FIRST; i++) {
    try {
      const start = process.hrtime.bigint();
      const response = await makeRequest(backend.port, "/users", "POST", {
        name: `Test User ${i}-${uuid}`,
        email: `test${timestamp}-${uuid}-${i}@example.com`,
      });
      const end = process.hrtime.bigint();

      if (response.statusCode === 200) {
        const elapsed = Number(end - start) / 1_000_000;
        // Discard first N results to account for cold starts
        if (i >= DISCARD_FIRST) {
          times.push(elapsed);
        }
      } else if (response.statusCode === 409) {
        // Conflict - duplicate key, but this shouldn't happen with unique emails
        if (i >= DISCARD_FIRST) {
          errors.push(`Status ${response.statusCode} (duplicate)`);
        }
      } else {
        if (i >= DISCARD_FIRST) {
          errors.push(`Status ${response.statusCode}`);
        }
      }
    } catch (error) {
      if (i >= DISCARD_FIRST) {
        errors.push(error.message);
      }
    }
  }

  return { times, errors };
}

async function benchmarkGet(backend) {
  const times = [];
  const errors = [];

  // Warm-up phase - discard results
  for (let i = 0; i < WARMUP_REQUESTS; i++) {
    try {
      await makeRequest(backend.port, "/users", "GET");
    } catch (error) {
      // Ignore warm-up errors
    }
  }

  // GET /users returns all users (should exist from init.sql)
  for (let i = 0; i < REQUESTS_PER_TEST + DISCARD_FIRST; i++) {
    try {
      const start = process.hrtime.bigint();
      const response = await makeRequest(backend.port, "/users", "GET");
      const end = process.hrtime.bigint();

      if (response.statusCode === 200) {
        const elapsed = Number(end - start) / 1_000_000;
        // Discard first N results to account for cold starts
        if (i >= DISCARD_FIRST) {
          times.push(elapsed);
        }
      } else {
        if (i >= DISCARD_FIRST) {
          errors.push(`Status ${response.statusCode}`);
        }
      }
    } catch (error) {
      if (i >= DISCARD_FIRST) {
        errors.push(error.message);
      }
    }
  }

  return { times, errors };
}

function calculateStats(times) {
  if (times.length === 0) return null;

  const sorted = [...times].sort((a, b) => a - b);
  const sum = times.reduce((a, b) => a + b, 0);
  const avg = sum / times.length;
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const median = sorted[Math.floor(sorted.length / 2)];
  const p95 = sorted[Math.floor(sorted.length * 0.95)];
  const p99 = sorted[Math.floor(sorted.length * 0.99)];

  // Calculate standard deviation
  const variance =
    times.reduce((acc, time) => acc + Math.pow(time - avg, 2), 0) /
    times.length;
  const stdDev = Math.sqrt(variance);

  return { avg, min, max, median, p95, p99, stdDev, count: times.length };
}

function formatStats(stats) {
  if (!stats) return "No data";
  return `Avg: ${stats.avg.toFixed(2)}ms | Min: ${stats.min.toFixed(
    2
  )}ms | Max: ${stats.max.toFixed(2)}ms | Median: ${stats.median.toFixed(
    2
  )}ms | StdDev: ${stats.stdDev.toFixed(2)}ms | P95: ${stats.p95.toFixed(
    2
  )}ms | P99: ${stats.p99.toFixed(2)}ms`;
}

async function runBenchmark() {
  console.log("=".repeat(80));
  console.log("BACKEND BENCHMARKING SUITE");
  console.log("=".repeat(80));
  console.log(`Iterations per compute: ${ITERATIONS.toLocaleString()}`);
  console.log(`Requests per test: ${REQUESTS_PER_TEST}`);
  console.log(`Warm-up requests: ${WARMUP_REQUESTS} (discarded)`);
  console.log(`First ${DISCARD_FIRST} results discarded (cold start)`);
  console.log("=".repeat(80));
  console.log();

  const results = {};

  for (const [key, backend] of Object.entries(BACKENDS)) {
    console.log(`\nTesting ${backend.name} (port ${backend.port})...`);
    console.log("-".repeat(80));

    results[key] = {};

    // Test Compute
    console.log("  Computing...");
    const computeResult = await benchmarkCompute(backend);
    results[key].compute = calculateStats(computeResult.times);
    console.log(`    ${formatStats(results[key].compute)}`);
    if (computeResult.errors.length > 0) {
      console.log(`    Errors: ${computeResult.errors.length}`);
    }

    // Test Insert
    console.log("  Inserting...");
    const insertResult = await benchmarkInsert(backend);
    results[key].insert = calculateStats(insertResult.times);
    console.log(`    ${formatStats(results[key].insert)}`);
    if (insertResult.errors.length > 0) {
      console.log(`    Errors: ${insertResult.errors.length}`);
    }

    // Test Get
    console.log("  Getting...");
    const getResult = await benchmarkGet(backend);
    results[key].get = calculateStats(getResult.times);
    console.log(`    ${formatStats(results[key].get)}`);
    if (getResult.errors.length > 0) {
      console.log(`    Errors: ${getResult.errors.length}`);
    }
  }

  // Summary comparison
  console.log("\n" + "=".repeat(80));
  console.log("SUMMARY COMPARISON");
  console.log("=".repeat(80));

  const tests = ["compute", "insert", "get"];
  for (const test of tests) {
    console.log(`\n${test.toUpperCase()}:`);
    const testResults = Object.entries(results)
      .map(([key, data]) => ({
        name: BACKENDS[key].name,
        avg: data[test]?.avg || Infinity,
      }))
      .sort((a, b) => a.avg - b.avg);

    testResults.forEach((result, index) => {
      if (result.avg === Infinity || isNaN(result.avg)) {
        console.log(
          `  ${(index + 1).toString().padStart(2)}. ${result.name.padEnd(
            20
          )} ${"N/A".padStart(8)} (all requests failed)`
        );
      } else {
        const firstAvg = testResults[0].avg;
        const barLength =
          firstAvg === Infinity || isNaN(firstAvg)
            ? 0
            : Math.min(Math.round((result.avg / firstAvg) * 20), 80); // Cap at 80 characters
        const bar = "█".repeat(barLength);
        console.log(
          `  ${(index + 1).toString().padStart(2)}. ${result.name.padEnd(
            20
          )} ${result.avg.toFixed(2).padStart(8)}ms ${bar}`
        );
      }
    });
  }

  console.log("\n" + "=".repeat(80));
}

// Check if backends are running
async function checkBackends() {
  console.log("Checking if backends are running...");
  const checks = [];

  for (const [key, backend] of Object.entries(BACKENDS)) {
    try {
      const response = await makeRequest(backend.port, "/compute", "POST", {
        iterations: 1,
      });
      checks.push({
        name: backend.name,
        status: response.statusCode === 200 ? "✓" : "✗",
      });
    } catch (error) {
      checks.push({ name: backend.name, status: "✗ (not running)" });
    }
  }

  checks.forEach((check) => {
    console.log(`  ${check.status} ${check.name}`);
  });

  const allRunning = checks.every((check) => check.status === "✓");
  if (!allRunning) {
    console.log(
      "\n⚠️  Some backends are not running. Please start all backends before benchmarking."
    );
    process.exit(1);
  }

  console.log("\n✓ All backends are running!\n");
}

async function main() {
  await checkBackends();
  await runBenchmark();
}

main().catch(console.error);
