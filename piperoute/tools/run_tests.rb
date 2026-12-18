# frozen_string_literal: true

# 모든 순수 Ruby 테스트 실행:  ruby piperoute/tools/run_tests.rb
Dir[File.join(__dir__, '..', 'test', '**', '*_test.rb')].sort.each { |f| require File.expand_path(f) }
