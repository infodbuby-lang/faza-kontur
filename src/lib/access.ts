export type Viewer = {
  role: "admin" | "staff";
  deviceId?: string | null;
  name?: string | null;
  department?: string | null;
};

export function canViewRequest(
  request: { deviceId: string; authorName: string; department: string },
  viewer: Viewer,
) {
  if (viewer.role === "admin") return true;
  if (viewer.deviceId && viewer.deviceId === request.deviceId) return true;
  const name = viewer.name?.trim().toLowerCase();
  const department = viewer.department?.trim().toLowerCase();
  if (!name || !department) return false;
  return (
    name === request.authorName.trim().toLowerCase() &&
    department === request.department.trim().toLowerCase()
  );
}
