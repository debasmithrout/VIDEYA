import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const DOCKER_PIPE = '\\\\.\\pipe\\docker_engine';

function dockerReqRaw(method, reqPath, bodyBuf, contentType) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        socketPath: DOCKER_PIPE,
        path: reqPath,
        method,
        headers: bodyBuf
          ? {
              'Content-Type': contentType || 'application/json',
              'Content-Length': bodyBuf.length,
            }
          : {},
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            resolve(buf);
          } else {
            reject(
              new Error(`Docker ${method} ${reqPath} failed (${res.statusCode}): ${buf.toString('utf8')}`)
            );
          }
        });
      }
    );
    req.on('error', reject);
    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

async function dockerJson(method, reqPath, body) {
  const buf = await dockerReqRaw(
    method,
    reqPath,
    body !== undefined ? Buffer.from(JSON.stringify(body), 'utf8') : undefined,
    'application/json'
  );
  return buf.length > 0 ? JSON.parse(buf.toString('utf8')) : null;
}

function parseArgs(argv) {
  const out = { mode: 'harden', specDir: '', containers: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--mode') out.mode = argv[++i];
    else if (argv[i] === '--spec-dir') out.specDir = argv[++i];
    else out.containers.push(argv[i]);
  }
  return out;
}

function getVolumeKeys(inspectJson) {
  return (inspectJson.Mounts || [])
    .filter((m) => m.Type === 'volume')
    .map((m) => `${m.Name || ''}=>${m.Destination || ''}`)
    .sort();
}

function checkStrictLoopbackBindings(inspectJson, containerName) {
  const violations = [];
  const hostBindings = inspectJson.HostConfig?.PortBindings || {};
  for (const [portKey, entries] of Object.entries(hostBindings)) {
    for (const entry of entries || []) {
      const ip = entry?.HostIp ?? '';
      if (ip !== '127.0.0.1') {
        violations.push(`${containerName} HostConfig ${portKey} bound to "${ip || '*'}"`);
      }
    }
  }
  const activePorts = inspectJson.NetworkSettings?.Ports || {};
  for (const [portKey, entries] of Object.entries(activePorts)) {
    if (!Array.isArray(entries)) continue;
    for (const entry of entries) {
      const ip = entry?.HostIp ?? '';
      if (ip !== '127.0.0.1') {
        violations.push(`${containerName} NetworkSettings ${portKey} bound to "${ip || '*'}"`);
      }
    }
  }
  return violations;
}

function buildCreatePayload(inspectJson, targetHostIp) {
  const cfg = { ...inspectJson.Config };
  const hostCfg = { ...inspectJson.HostConfig };

  const newBindings = {};
  for (const [portKey, entries] of Object.entries(hostCfg.PortBindings || {})) {
    newBindings[portKey] = (entries || []).map((b) => ({
      HostIp: targetHostIp !== undefined ? targetHostIp : (b.HostIp ?? ''),
      HostPort: b.HostPort,
    }));
  }
  hostCfg.PortBindings = newBindings;

  const netNames = Object.keys(inspectJson.NetworkSettings?.Networks || {});
  const primaryNet =
    hostCfg.NetworkMode && inspectJson.NetworkSettings?.Networks?.[hostCfg.NetworkMode]
      ? hostCfg.NetworkMode
      : netNames[0];

  const endpointsConfig = {};
  if (primaryNet) {
    const netObj = inspectJson.NetworkSettings.Networks[primaryNet];
    endpointsConfig[primaryNet] = {
      Aliases: (netObj.Aliases || []).filter((a) => !inspectJson.Id.startsWith(a)),
    };
  }

  return {
    createBody: {
      ...cfg,
      HostConfig: hostCfg,
      NetworkingConfig: primaryNet ? { EndpointsConfig: endpointsConfig } : undefined,
    },
    extraNets: netNames
      .filter((n) => n !== primaryNet)
      .map((n) => ({
        name: n,
        aliases: (inspectJson.NetworkSettings.Networks[n].Aliases || []).filter(
          (a) => !inspectJson.Id.startsWith(a)
        ),
      })),
  };
}

async function main() {
  const { mode, specDir, containers } = parseArgs(process.argv.slice(2));
  if (!['harden', 'rollback', 'verify'].includes(mode) || containers.length === 0) {
    throw new Error(
      'Usage: node rebind-loopback.mjs --mode harden|rollback|verify [--spec-dir <dir>] <container...>'
    );
  }
  if ((mode === 'harden' || mode === 'rollback') && !specDir) {
    throw new Error('--spec-dir is required for harden and rollback modes.');
  }
  if (specDir) {
    fs.mkdirSync(specDir, { recursive: true });
  }

  if (mode === 'verify') {
    const allViolations = [];
    for (const name of containers) {
      const liveInspect = await dockerJson('GET', `/containers/${encodeURIComponent(name)}/json`);
      const violations = checkStrictLoopbackBindings(liveInspect, name);
      if (violations.length > 0) {
        allViolations.push(...violations);
      }
      console.log(
        `[verify] ${name}: running=${Boolean(liveInspect.State?.Running)} violations=${violations.length}`
      );
    }
    if (allViolations.length > 0) {
      throw new Error(`Loopback binding verification failed:\n${allViolations.join('\n')}`);
    }
    return;
  }

  for (const name of containers) {
    const specFile = path.join(specDir, `${name}.prehardening.json`);
    const liveInspect = await dockerJson('GET', `/containers/${encodeURIComponent(name)}/json`);
    const expectedVolumes = getVolumeKeys(liveInspect);

    let baseSpec;
    if (mode === 'harden') {
      const existingViolations = checkStrictLoopbackBindings(liveInspect, name);
      if (existingViolations.length === 0 && liveInspect.State?.Running) {
        console.log(`[harden] ${name} already strictly bound to 127.0.0.1 and running.`);
        continue;
      }
      baseSpec = liveInspect;
      fs.writeFileSync(specFile, JSON.stringify(baseSpec, null, 2), 'utf8');
    } else {
      if (!fs.existsSync(specFile)) {
        throw new Error(`Missing rollback spec: ${specFile}`);
      }
      baseSpec = JSON.parse(fs.readFileSync(specFile, 'utf8'));
    }

    // Preserve Kong's CLI-injected declarative config and TLS certs across wrapper recreation
    let kongTar = null;
    if (name.includes('_kong_')) {
      kongTar = await dockerReqRaw(
        'GET',
        `/containers/${encodeURIComponent(name)}/archive?path=%2Fhome%2Fkong`
      );
      console.log(`[${mode}] Captured /home/kong archive (${kongTar.length} bytes)`);
    }

    const { createBody, extraNets } = buildCreatePayload(
      baseSpec,
      mode === 'harden' ? '127.0.0.1' : undefined
    );

    console.log(`[${mode}] Stopping ${name}...`);
    try {
      await dockerReqRaw('POST', `/containers/${encodeURIComponent(name)}/stop?t=30`);
    } catch {
      // Ignore if already stopped
    }

    console.log(`[${mode}] Removing old container wrapper ${name} (preserving volumes)...`);
    await dockerReqRaw('DELETE', `/containers/${encodeURIComponent(name)}`);

    console.log(`[${mode}] Recreating ${name}...`);
    const created = await dockerJson(
      'POST',
      `/containers/create?name=${encodeURIComponent(name)}`,
      createBody
    );

    if (kongTar) {
      await dockerReqRaw(
        'PUT',
        `/containers/${encodeURIComponent(name)}/archive?path=%2Fhome`,
        kongTar,
        'application/x-tar'
      );
      console.log(`[${mode}] Restored /home/kong archive cleanly`);
    }

    for (const net of extraNets) {
      await dockerJson('POST', `/networks/${encodeURIComponent(net.name)}/connect`, {
        Container: created.Id,
        EndpointConfig: { Aliases: net.aliases },
      });
    }

    console.log(`[${mode}] Starting ${name}...`);
    await dockerReqRaw('POST', `/containers/${encodeURIComponent(name)}/start`);

    const postInspect = await dockerJson('GET', `/containers/${encodeURIComponent(name)}/json`);
    const postVolumes = getVolumeKeys(postInspect);
    if (JSON.stringify(expectedVolumes) !== JSON.stringify(postVolumes)) {
      throw new Error(
        `Volume preservation check failed for ${name}: expected ${JSON.stringify(expectedVolumes)}, got ${JSON.stringify(postVolumes)}`
      );
    }

    if (mode === 'harden') {
      const violations = checkStrictLoopbackBindings(postInspect, name);
      if (violations.length > 0) {
        throw new Error(`Post-harden loopback check failed:\n${violations.join('\n')}`);
      }
    }

    console.log(`[${mode}] Done: ${name} -> ${created.Id.slice(0, 12)} (volumes preserved: ${postVolumes.length})`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
