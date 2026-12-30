import 'package:flutter/widgets.dart';

/// App-wide route observer used by widgets that need to pause work (for
/// example hero trailers) when another screen covers them and resume on return.
final RouteObserver<ModalRoute<void>> appRouteObserver =
    RouteObserver<ModalRoute<void>>();
