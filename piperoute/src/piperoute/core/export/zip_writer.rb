# frozen_string_literal: true

require 'zlib'

module HyeRyeonTools
  module PipeRoute
    module Core
      module Export
        # 외부 gem 없이 ZIP 파일을 만든다 (Zlib raw deflate + CRC32). .xlsx와 .rbz 모두 이것을 쓴다.
        #   zip = ZipWriter.new
        #   zip.add('폴더/파일.txt', 문자열)
        #   File.binwrite(path, zip.to_s)
        class ZipWriter
          Entry = Struct.new(:name, :data, :crc, :comp, :method, :offset, :time)

          def initialize
            @entries = []
          end

          def add(name, data, time: Time.now)
            raw = data.to_s.b
            deflated = deflate(raw)
            method, comp = deflated.bytesize < raw.bytesize ? [8, deflated] : [0, raw]
            @entries << Entry.new(name.to_s.dup.force_encoding(Encoding::UTF_8), raw, Zlib.crc32(raw), comp, method, 0, time)
            self
          end

          def names = @entries.map(&:name)

          def to_s
            out = String.new(encoding: Encoding::BINARY)
            @entries.each do |e|
              e.offset = out.bytesize
              out << local_header(e) << e.comp
            end
            cd_start = out.bytesize
            @entries.each { |e| out << central_header(e) }
            cd_size = out.bytesize - cd_start
            out << [0x06054b50, 0, 0, @entries.size, @entries.size, cd_size, cd_start, 0].pack('VvvvvVVv')
            out
          end

          def write(path)
            File.binwrite(path, to_s)
          end

          private

          def deflate(raw)
            z = Zlib::Deflate.new(Zlib::DEFAULT_COMPRESSION, -Zlib::MAX_WBITS)
            out = z.deflate(raw, Zlib::FINISH)
            z.close
            out
          end

          def dos_time(t)
            time = (t.hour << 11) | (t.min << 5) | (t.sec / 2)
            date = ((t.year - 1980) << 9) | (t.month << 5) | t.day
            [time, date]
          end

          FLAG_UTF8 = 0x0800

          def local_header(e)
            name = e.name.b
            tm, dt = dos_time(e.time)
            [0x04034b50, 20, FLAG_UTF8, e.method, tm, dt, e.crc, e.comp.bytesize, e.data.bytesize, name.bytesize, 0]
              .pack('VvvvvvVVVvv') + name
          end

          def central_header(e)
            name = e.name.b
            tm, dt = dos_time(e.time)
            [0x02014b50, 20, 20, FLAG_UTF8, e.method, tm, dt, e.crc, e.comp.bytesize, e.data.bytesize, name.bytesize,
             0, 0, 0, 0, 0, e.offset].pack('VvvvvvvVVVvvvvvVV') + name
          end
        end
      end
    end
  end
end
