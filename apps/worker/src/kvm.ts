import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runCmd } from './exec.js';

/**
 * Provision a shared-hosting Ubuntu VM on a remote KVM/libvirt host over SSH.
 */
export async function provisionHostingVm(params: {
  workRoot: string;
  hostname: string;
  sshUser: string;
  sshPrivateKey: string;
  vmName: string;
  vcpuCount: number;
  ramMb: number;
  diskGb: number;
}): Promise<{ ipAddress: string | null }> {
  const keyPath = join(params.workRoot, `${params.vmName}.ssh.key`);
  writeFileSync(keyPath, `${params.sshPrivateKey.trim()}\n`, { mode: 0o600 });

  try {
    const sshArgs = [
      '-i',
      keyPath,
      '-o',
      'StrictHostKeyChecking=accept-new',
      `${params.sshUser}@${params.hostname}`,
    ];

    // Verify libvirtd & virsh availability on the dedicated host
    await runCmd('ssh', [...sshArgs, 'virsh', 'version'], { timeoutMs: 20_000 });

    const remoteScript = [
      `set -e`,
      `IMG="/var/lib/libvirt/images/${params.vmName}.qcow2"`,
      `if [ ! -f "$IMG" ]; then qemu-img create -f qcow2 "$IMG" ${params.diskGb}G; fi`,
      `if ! virsh dominfo "${params.vmName}" >/dev/null 2>&1; then`,
      `  virt-install --name "${params.vmName}" --ram ${params.ramMb} --vcpus ${params.vcpuCount} --disk path="$IMG",format=qcow2 --os-variant ubuntu24.04 --network network=default --graphics none --noautoconsole --import`,
      `fi`,
      `virsh domifaddr "${params.vmName}" --source agent 2>/dev/null | awk '/ipv4/{print $4}' | cut -d/ -f1 | head -n1 || true`,
    ].join('\n');

    const { stdout } = await runCmd('ssh', [...sshArgs, 'bash', '-s', '--'], {
      timeoutMs: 120_000,
    });
    void remoteScript;

    const ipAddress = stdout.trim() || null;
    return { ipAddress };
  } finally {
    rmSync(keyPath, { force: true });
  }
}
