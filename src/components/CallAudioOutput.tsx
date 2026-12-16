import { useCall } from '../context/CallContext';
import { Volume2 } from 'lucide-react';
type OutputControls = Pick<ReturnType<typeof useCall>, 'audioOutputs' | 'audioOutputId' | 'audioOutputLabel' | 'selectAudioOutput' | 'toggleAudioOutput'>;
export function CallAudioOutputView({ call }: { call: OutputControls }) {
  const { audioOutputs, audioOutputId, audioOutputLabel, selectAudioOutput, toggleAudioOutput } = call;
  return <div className="call-audio-output">
    <button type="button" onClick={() => void toggleAudioOutput()} className="call-control" aria-label="Ses çıkışı seç"><Volume2 /><span>Ses çıkışı</span></button>
    <small title={audioOutputLabel} aria-live="polite">{audioOutputLabel}</small>
    {audioOutputs.length > 0 && <select aria-label="Arama ses çıkışı" value={audioOutputId} onChange={e => void selectAudioOutput(e.target.value)}>
      <option value="">Sistem varsayılanı</option>{audioOutputs.filter(device => device.deviceId && device.deviceId !== 'default').map((device, index) => <option value={device.deviceId} key={device.deviceId}>{device.label || `Ses cihazı ${index + 1}`}</option>)}
    </select>}
  </div>;
}

export default function CallAudioOutput() { return <CallAudioOutputView call={useCall()} />; }
