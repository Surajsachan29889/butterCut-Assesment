export interface Overlay {
  id: string;
  type: "text" | "image" | "video";
  content: string;
  x: number;
  y: number;
  width: number;
  height: number;
  startTime: number;
  endTime: number;
}


