import ReplayKit
import LiveKit

// LiveKit handles ReplayKit sample transport and forwards frames to the app's
// active LiveKit room through its shared app-group IPC channel.
final class SampleHandler: LKSampleHandler, @unchecked Sendable {
    override var enableLogging: Bool { true }
}
