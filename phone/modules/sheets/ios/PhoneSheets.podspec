# Showing a file, and printing the page.
Pod::Spec.new do |s|
  s.name           = 'PhoneSheets'
  s.version        = '1.0.0'
  s.summary        = 'Showing a file, and printing the page'
  s.description    = 'Showing a file, and printing the page'
  s.license        = 'MIT'
  s.author         = 'Wanderment'
  s.homepage       = 'https://github.com/fdsimms/trip-planner'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,c,swift}'
end
