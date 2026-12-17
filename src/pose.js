import * as THREE from 'three';

// Helpers for posing arms to reach a chosen spot, used by the bow and sword moves. Places and
// directions are in the hero's own space: feet at the origin, facing +z, her left at +x.

const UPPER = 0.27; // shoulder to elbow
export const ease = (k) => { const c = Math.min(1, Math.max(0, k)); return c * c * (3 - 2 * c); };

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), basis = new THREE.Matrix4();
// A turn that points a limb (which hangs down its own -y) along `dir`, with its front towards `front`
function along(out, dir, front) {
  Y.copy(dir).negate().normalize();
  Z.copy(front).addScaledVector(Y, -front.dot(Y));
  if (Z.lengthSq() < 1e-6) Z.set(Y.y, Y.z, Y.x);
  Z.normalize();
  X.crossVectors(Y, Z);
  return out.setFromRotationMatrix(basis.makeBasis(X, Y, Z));
}

export function createPose({ hips, torso }) {
  const body = new THREE.Matrix4(), inverse = new THREE.Matrix4(), m = new THREE.Matrix4();
  const to = new THREE.Vector3(), bend = new THREE.Vector3(), face = new THREE.Vector3(), elbow = new THREE.Vector3(), rest = new THREE.Vector3();
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
  const pose = {
    body, // from the torso to the hero
    // Call after moving the hips or torso.
    refresh() {
      hips.updateMatrix();
      torso.updateMatrix();
      body.multiplyMatrices(hips.matrix, torso.matrix);
      inverse.copy(body).invert();
    },
    // Blends an arm by `w` towards having the point `reach` below the elbow at `target`, elbow towards `pole`.
    reach(arm, target, pole, front, reach, w) {
      to.copy(target).applyMatrix4(inverse).sub(arm.upper.position);
      bend.copy(pole).transformDirection(inverse);
      face.copy(front).transformDirection(inverse);
      const far = Math.min(UPPER + reach - 0.003, Math.max(0.12, to.length()));
      to.normalize();
      const near = (UPPER * UPPER - reach * reach + far * far) / (2 * far);
      bend.addScaledVector(to, -bend.dot(to)).normalize();
      elbow.copy(to).multiplyScalar(near).addScaledVector(bend, Math.sqrt(Math.max(0, UPPER * UPPER - near * near)));
      rest.copy(to).multiplyScalar(far).sub(elbow);
      along(q1, elbow, face);
      along(q2, rest, face).premultiply(arm.upper.quaternion.clone().copy(q1).invert());
      arm.upper.quaternion.slerp(q1, w);
      arm.lower.quaternion.slerp(q2, w);
    },
    // From something carried by the forearm to the hero
    forearm(arm, out) {
      arm.upper.updateMatrix();
      arm.lower.updateMatrix();
      return out.multiplyMatrices(body, arm.upper.matrix).multiply(arm.lower.matrix);
    },
    hand: (arm, reach, out) => out.set(0, -reach, 0).applyMatrix4(pose.forearm(arm, m)),
  };
  return pose;
}
