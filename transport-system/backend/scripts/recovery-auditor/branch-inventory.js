/**
 * Recovery Auditor Neon Branch Inventory
 * Lists accessible Neon branches via API (read-only)
 */

const STATUS = require('./config').STATUS;

const NEON_API_BASE = 'https://console.neon.tech/api/v2';

async function fetchNeonBranches(apiKey, projectId) {
  if (!apiKey || !projectId) {
    return {
      success: false,
      reason: 'NEON_API_KEY and NEON_PROJECT_ID must be set',
      branches: [],
      status: STATUS.BLOCKED
    };
  }

  try {
    const response = await fetch(`${NEON_API_BASE}/projects/${projectId}/branches`, {
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Accept': 'application/json'
      }
    });

    if (!response.ok) {
      const error = await response.text().catch(() => 'Unknown error');
      return {
        success: false,
        reason: `Neon API error: ${response.status} ${response.statusText} - ${error}`,
        branches: [],
        status: STATUS.BLOCKED
      };
    }

    const data = await response.json();
    const branches = (data.branches || []).map(b => ({
      id: b.id,
      name: b.name,
      parentId: b.parent_id,
      createdAt: b.created_at,
      updatedAt: b.updated_at,
      status: b.status,
      isPrimary: b.primary,
      endpointId: b.endpoint_id,
      computeId: b.compute_id
    }));

    return {
      success: true,
      branches,
      status: STATUS.PASS
    };
  } catch (error) {
    return {
      success: false,
      reason: `Neon API request failed: ${error.message}`,
      branches: [],
      status: STATUS.BLOCKED
    };
  }
}

function findBranchByName(branches, targetName) {
  return branches.find(b => b.name === targetName) || null;
}

function findBranchByHostname(branches, hostname) {
  return branches.find(b => 
    b.id && hostname.includes(b.id)
  ) || null;
}

async function getBranchInventory(sources) {
  const apiKey = process.env.NEON_API_KEY;
  const projectId = process.env.NEON_PROJECT_ID;

  if (!apiKey || !projectId) {
    return {
      configured: false,
      reason: 'NEON_API_KEY and/or NEON_PROJECT_ID not configured',
      branches: [],
      sourceBranches: {}
    };
  }

  const result = await fetchNeonBranches(apiKey, projectId);
  
  const sourceBranches = {};
  if (result.success) {
    for (const [sourceKey, source] of Object.entries(sources)) {
      if (source.identity?.pooledHostname) {
        const branch = findBranchByHostname(result.branches, source.identity.pooledHostname);
        if (branch) {
          sourceBranches[sourceKey] = branch;
        } else {
          const byName = findBranchByName(result.branches, source.config?.name);
          if (byName) {
            sourceBranches[sourceKey] = byName;
          }
        }
      }
    }
  }

  return {
    configured: true,
    ...result,
    sourceBranches
  };
}

module.exports = {
  fetchNeonBranches,
  findBranchByName,
  findBranchByHostname,
  getBranchInventory
};