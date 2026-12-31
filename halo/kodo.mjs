import { createHash } from 'node:crypto';

export const kodoPluginName = 'PluginS3ObjectStorage';
const pluginJar = 'plugin-s3-1.18.0.jar';
const pluginUrl = 'https://github.com/halo-dev/plugin-s3/releases/download/v1.18.0/' + pluginJar;
const pluginSha256 = '91233378fa08ed682223ec0f96973be0335302f162b27481107665cb553347d0';
const policyName = 'sinan-qiniu-kodo';
const configMapName = policyName + '-config';
const configMaps = '/api/v1alpha1/configmaps';
const policies = '/apis/storage.halo.run/v1alpha1/policies';

export function kodoSettings(env = process.env) {
  const region = env.KODO_REGION?.trim();
  const accessKey = env.KODO_ACCESS_KEY?.trim();
  const accessSecret = env.KODO_SECRET_KEY?.trim();
  if (!region || !/^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(region)) {
    throw new Error('请将 KODO_REGION 设置为七牛空间概览显示的 S3 Region ID。');
  }
  if (!accessKey || !accessSecret) throw new Error('请设置 KODO_ACCESS_KEY 和 KODO_SECRET_KEY。');

  return {
    bucket: env.KODO_BUCKET?.trim() || 'risaac-blog',
    endpointProtocol: 'https',
    endpoint: `s3.${region}.qiniucs.com`,
    enablePathStyleAccess: true,
    accessKey,
    accessSecret,
    region,
    location: 'blog',
    randomFilenameMode: 'uuid',
    duplicateFilenameHandling: 'randomAlphanumeric',
    protocol: 'https',
    domain: 'oss.isaacyn.cn',
  };
}

export async function makeKodoPluginUpload() {
  const response = await fetch(pluginUrl, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error(`下载 Halo S3 插件失败，HTTP ${response.status}。`);
  const jar = await response.arrayBuffer();
  if (createHash('sha256').update(Buffer.from(jar)).digest('hex') !== pluginSha256) {
    throw new Error('Halo S3 插件校验失败。');
  }
  const form = new FormData();
  form.set('file', new Blob([jar], { type: 'application/java-archive' }), pluginJar);
  return form;
}

export async function configureKodo(api, settings) {
  const policy = await api('GET', `${policies}/${policyName}`, null, true);
  if (policy && (policy.spec.templateName !== 's3os' || policy.spec.configMapName !== configMapName)) {
    throw new Error('Halo 中已有同名附件策略，请核对策略标识。');
  }
  const config = await api('GET', `${configMaps}/${configMapName}`, null, true);
  const current = JSON.parse(config?.data?.default || '{}');
  const changed = Object.entries(settings).some(([key, value]) => current[key] !== value);

  if (!policy || changed) {
    await api('POST', '/apis/s3os.halo.run/v1alpha1/policies/s3/validation', settings);
  }
  if (changed) {
    const data = { ...config?.data, default: JSON.stringify({ ...current, ...settings }) };
    if (config) {
      await api('PUT', `${configMaps}/${configMapName}`, { ...config, data });
    } else {
      await api('POST', configMaps, {
        apiVersion: 'v1alpha1', kind: 'ConfigMap', metadata: { name: configMapName }, data,
      });
    }
  }
  if (!policy) {
    await api('POST', policies, {
      apiVersion: 'storage.halo.run/v1alpha1', kind: 'Policy', metadata: { name: policyName },
      spec: { displayName: '七牛云 Kodo · blog/', templateName: 's3os', configMapName },
    });
  }

  const systemPath = `${configMaps}/system`;
  const system = await api('GET', systemPath);
  const attachment = JSON.parse(system.data?.attachment || '{}');
  if (attachment.console?.policyName !== policyName || attachment.uc?.policyName !== policyName) {
    const config = {
      ...attachment,
      console: { ...attachment.console, policyName },
      uc: { ...attachment.uc, policyName },
    };
    await api('PUT', systemPath, { ...system, data: { ...system.data, attachment: JSON.stringify(config) } });
  }
}
